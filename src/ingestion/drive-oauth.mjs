import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {log} from '../logging.mjs';

const authUrl='https://accounts.google.com/o/oauth2/v2/auth', tokenUrl='https://oauth2.googleapis.com/token';
const scope='https://www.googleapis.com/auth/drive.readonly', folderType='application/vnd.google-apps.folder';
const endpoint='https://www.googleapis.com/drive/v3/files';
const random=()=>randomBytes(32).toString('base64url');
const reject=(code,message)=>{throw Object.assign(new Error(message),{code})};
const folderId=id=>typeof id==='string' && /^[\w-]{1,256}$/.test(id);

export function runImporter(input,database=process.env.DATABASE_URL){
  return new Promise((resolve,reject)=>{
    const script=fileURLToPath(new URL('../../deploy/google_drive_sync.py',import.meta.url));
    const child=spawn(process.env.CORTEX_DRIVE_PYTHON||'python', [script,'--oauth-stdin'],{
      windowsHide:true,stdio:['pipe','pipe','ignore'],timeout:3600000,
      env:Object.fromEntries(Object.entries({...process.env,DATABASE_URL:database}).filter(([k])=>/^(PATH|SystemRoot|TEMP|TMP|HOME|USERPROFILE|LANG|DATABASE_URL|SSL_CERT_FILE|REQUESTS_CA_BUNDLE|CORTEX_LOG_.*)$/i.test(k)))
    });
    let output='';child.stdout.setEncoding('utf8');
    child.stdout.on('data',part=>{output+=part;if(output.length>4096)child.kill()});
    child.on('error',reject);child.stdin.on('error',()=>{});
    child.on('close',code=>{try{if(code!==0)throw Error();resolve(JSON.parse(output))}catch{reject(Error('Drive import failed'))}});
    child.stdin.end(JSON.stringify(input));
  });
}

export function driveConnector(db,master,{http=fetch,importer=runImporter}={}){
  const key=master&&createHash('sha256').update('cortex-google-drive-v1\0').update(master).digest();
  const flows=new Map();
  function seal(value,label){
    if(!key)reject(503,'Configure CORTEX_DRIVE_SECRET_KEY for Google Drive.');
    const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(label));
    const bytes=Buffer.concat([c.update(value,'utf8'),c.final()]);
    return [iv,c.getAuthTag(),bytes].map(x=>x.toString('base64url')).join('.');
  }
  function open(value,label){
    if(!key)reject(503,'Configure CORTEX_DRIVE_SECRET_KEY for Google Drive.');
    const [iv,tag,bytes]=value.split('.').map(x=>Buffer.from(x,'base64url'));
    const d=createDecipheriv('aes-256-gcm',key,iv);d.setAAD(Buffer.from(label));d.setAuthTag(tag);
    return Buffer.concat([d.update(bytes),d.final()]).toString();
  }
  async function google(url,options){
    const res=await http(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!res.ok)reject(502,'Google declined the request. Check access and try connecting again.');
    return res.json();
  }
  async function app(){return (await db.query('SELECT * FROM drive_oauth_app')).rows[0]}
  function flow(cookie){
    const f=flows.get(cookie);
    if(!f || f.until<Date.now()){flows.delete(cookie);reject(400,'Google sign-in expired. Connect again.')}
    return f;
  }
  async function status(cookie){
    const a=await app(), f=flows.get(cookie);
    const accounts=(await db.query('SELECT account FROM projects UNION SELECT account FROM documents UNION SELECT account FROM feeds UNION SELECT account FROM chats ORDER BY account')).rows.map(x=>x.account);
    const connections=(await db.query('SELECT account,title,checked,summary,credential IS NOT NULL AS connected FROM drive_connections ORDER BY account')).rows;
    return {configured:!!a,callback:a?.callback,choosing:!!(f?.token && f.until>Date.now()),accounts,connections};
  }
  async function setup(b,origin){
    if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(b.clientId)||typeof b.secret!=='string'||!b.secret.trim()||b.secret.length>1024)
      reject(400,'Enter the web OAuth client ID and secret from Google Cloud.');
    const url=new URL(origin);
    if(url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
      reject(400,'Google sign-in needs an HTTPS address or localhost.');
    const callback=url.origin+'/google-drive/callback';
    const saved=await db.query(`INSERT INTO drive_oauth_app(client_id,secret,callback) VALUES($1,$2,$3)
      ON CONFLICT(singleton) DO UPDATE SET secret=excluded.secret,callback=excluded.callback
      WHERE drive_oauth_app.client_id=excluded.client_id RETURNING singleton`,
      [b.clientId,seal(b.secret,'app'),callback]);
    if(!saved.rowCount)reject(409,'Use the existing OAuth client ID when rotating its secret.');
    return {callback};
  }
  async function start(){
    const a=await app();if(!a)reject(409,'Complete Google Drive setup first.');
    for(const [id,f] of flows)if(f.until<Date.now())flows.delete(id);
    if(flows.size>=256)reject(429,'Too many pending sign-ins. Try again later.');
    const cookie=random(),state=random(),verifier=random(),url=new URL(authUrl);
    flows.set(cookie,{state,verifier,until:Date.now()+900000});
    url.search=new URLSearchParams({client_id:a.client_id,redirect_uri:a.callback,response_type:'code',scope,state,
      access_type:'offline',prompt:'consent',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
    return {cookie,url:url.href};
  }
  async function callback(cookie,params){
    const f=flow(cookie);
    if(!f.state || f.state!==params.get('state'))reject(400,'Google sign-in could not be verified.');
    delete f.state;
    if(!params.get('code'))reject(400,'Google sign-in was cancelled. Return to Imports to try again.');
    const a=await app();
    const t=await google(tokenUrl,{method:'POST',body:new URLSearchParams({client_id:a.client_id,client_secret:open(a.secret,'app'),
      redirect_uri:a.callback,grant_type:'authorization_code',code:params.get('code'),code_verifier:f.verifier})});
    if(!t.refresh_token || !t.access_token || !t.scope?.split(' ').includes(scope))reject(400,'Grant read-only Drive access and reconnect.');
    Object.assign(f,{token:t.access_token,refresh:t.refresh_token,until:Date.now()+600000});
  }
  async function choose(cookie,b){
    const f=flow(cookie);if(!f.token)reject(403,'Finish Google sign-in first.');
    const headers={Authorization:'Bearer '+f.token};
    if(b.action==='folders'){
      const q=String(b.search||'').slice(0,128).replaceAll('\\','\\\\').replaceAll("'","\\'");
      const params=new URLSearchParams({q:"trashed=false and mimeType='"+folderType+"'"+(q?" and name contains '"+q+"'":''),fields:'nextPageToken,incompleteSearch,files(id,name,webViewLink)',pageSize:'50',orderBy:'name',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});
      if(b.page)params.set('pageToken',String(b.page).slice(0,2048));
      return google(endpoint+'?'+params,{headers});
    }
    if(!folderId(b.folder)||typeof b.account!=='string'||!b.account.trim()||b.account.length>256||b.account.includes('\0'))reject(400,'Choose a folder and destination account.');
    const file=await google(endpoint+'/'+b.folder+'?supportsAllDrives=true&fields=id,name,mimeType,trashed,driveId',{headers});
    if(file.trashed || file.mimeType!==folderType || file.id!==b.folder)reject(400,'Choose an accessible folder.');
    if(f.claimed || flow(cookie)!==f)reject(409,'This folder selection is already being saved.');
    f.claimed=true;
    try{
      const saved=await db.query(`INSERT INTO drive_connections(account,folder,title,shared_drive,credential)
        SELECT $1,$2,$3,$4,$5 WHERE NOT EXISTS(SELECT FROM google_drive_cursor WHERE account=$1)
          OR EXISTS(SELECT FROM drive_connections WHERE account=$1 AND folder=$2 AND credential IS NULL)
        ON CONFLICT(account) DO UPDATE SET credential=excluded.credential,due=now(),summary=NULL
        WHERE drive_connections.credential IS NULL AND drive_connections.folder=excluded.folder RETURNING account`,
        [b.account,file.id,file.name,file.driveId||null,seal(f.refresh,'account:'+b.account)]);
      if(!saved.rowCount)reject(409,'That destination already has a Drive enrollment. Choose another account.');
      flows.delete(cookie);return {queued:true};
    }finally{f.claimed=false}
  }
  let busy=false;
  async function tick(){
    if(busy)return;busy=true;let client;
    try{
      for(const [id,f] of flows)if(f.until<Date.now())flows.delete(id);
      client=await db.connect();await client.query('BEGIN');
      const c=(await client.query('SELECT * FROM drive_connections WHERE credential IS NOT NULL AND due<=now() ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED')).rows[0];
      if(c){
        const a=await app();let summary;
        try{summary=await importer({account:c.account,roots:[c.folder],shared_drive:c.shared_drive,client_id:a.client_id,
          client_secret:open(a.secret,'app'),refresh_token:open(c.credential,'account:'+c.account)});}
        catch{summary={error:'Sync failed. Check Google access and the connector installation.'};log.warn('drive.import_failed')}
        await client.query("UPDATE drive_connections SET checked=now(),due=now()+interval '5 minutes',summary=$2 WHERE account=$1",[c.account,summary]);
      }
      await client.query('COMMIT');
    }catch{if(client)await client.query('ROLLBACK').catch(()=>{});log.warn('drive.scheduler_failed')}
    finally{client?.release();busy=false}
  }
  async function disconnect(account){
    await db.query('UPDATE drive_connections SET credential=NULL WHERE account=$1',[account]);return {disconnected:true};
  }
  function pairing(cookie){
    const f=flow(cookie);if(!f.token || f.claimed)reject(409,'Finish Google sign-in first.');
    f.pairing=random();
    return {code:f.pairing};
  }
  function claim(code){
    if(typeof code!=='string'||code.length!==43)reject(400,'Invalid pairing code.');
    for(const [cookie,f] of flows){
      if(f.pairing!==code || f.until<=Date.now() || f.claimed)continue;
      delete f.pairing;flows.delete(cookie);
      const next=random();flows.set(next,f);return next;
    }
    reject(400,'Pairing code expired or already used.');
  }
  async function syncFolder(account,folder,checkOnly=false){
    const {rows:[c]}=await db.query('SELECT * FROM drive_connections WHERE account=$1 AND folder=$2 AND credential IS NOT NULL',[account,folder]);
    if(!c)reject(409,'Drive enrollment changed');
    const a=await app();
    if(checkOnly){
      const token=await google(tokenUrl,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',
        client_id:a.client_id,client_secret:open(a.secret,'app'),refresh_token:open(c.credential,'account:'+account)})});
      const file=await google(endpoint+'/'+encodeURIComponent(folder)+'?supportsAllDrives=true&fields=id,mimeType,trashed',{headers:{Authorization:'Bearer '+token.access_token}});
      if(file.id!==folder||file.trashed||file.mimeType!==folderType)reject(409,'Drive folder unavailable');
      return;
    }
    return importer({account,roots:[folder],shared_drive:c.shared_drive,client_id:a.client_id,client_secret:open(a.secret,'app'),refresh_token:open(c.credential,'account:'+account)});
  }
  return {status,setup,start,callback,choose,disconnect,tick,pairing,claim,syncFolder};
}
