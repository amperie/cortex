import {randomUUID,createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import {connectorSecrets} from './connector-secrets.mjs';
import {saveDocument} from './knowledge.mjs';

const api='https://api.github.com',login='https://github.com/login';
const fail=(code,message)=>{throw Object.assign(Error(message),{code})};
const jsonHeaders={'Content-Type':'application/json',Accept:'application/json'};
const maxZip=128*1024*1024;
export function githubConnector(db,master,http=fetch){
  const secrets=connectorSecrets(master,'cortex-github-v1'),pending=new Map();
  async function request(url,options={}){
    const response=await http(url,{signal:AbortSignal.timeout(30000),redirect:'error',...options});
    if(!response.ok)fail(502,'GitHub request failed (HTTP '+response.status+'). Check app access, authorization and API rate limits.');
    return response.json();
  }
  const headers=token=>({Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'});
  const form=(url,data)=>request(url,{method:'POST',headers:jsonHeaders,body:JSON.stringify(data)});
  async function repositories(token){
    const repos=new Map();
    async function* pages(path,key){
      for(let page=1;;page++){
        const data=await request(api+path+'?per_page=100&page='+page,{headers:headers(token)});
        yield* data[key];
        if(data[key].length<100)return;
      }
    }
    for await(const app of pages('/user/installations','installations'))
      for await(const r of pages('/user/installations/'+app.id+'/repositories','repositories'))
        repos.set(r.id,{id:String(r.id),name:r.full_name,private:r.private,branch:r.default_branch});
    return [...repos.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  async function tokenRepos(token){
    const repos=[];
    for(let page=1;;page++){
      const batch=await request(api+'/user/repos?per_page=100&page='+page,{headers:headers(token)});
      for(const r of batch)repos.push({id:String(r.id),name:r.full_name,private:r.private,branch:r.default_branch});
      if(batch.length<100)return repos.sort((a,b)=>a.name.localeCompare(b.name));
    }
  }
  async function connection(account){
    const row=(await db.query('SELECT * FROM github_connections WHERE account=$1',[account])).rows[0];
    if(!row)fail(409,'Connect GitHub for this workspace first.');
    if(row.client_id==='env-token'&&!process.env.CORTEX_GITHUB_TOKEN)fail(409,'Configure CORTEX_GITHUB_TOKEN on the server.');
    return {...row,token:row.client_id==='env-token'?process.env.CORTEX_GITHUB_TOKEN:secrets.open(row.credential,account)};
  }
  return {
    async connect(account){
      const token=process.env.CORTEX_GITHUB_TOKEN;
      if(!token)fail(409,'Configure CORTEX_GITHUB_TOKEN on the server.');
      const user=await request(api+'/user',{headers:headers(token)}),repos=await tokenRepos(token);
      await db.query(`INSERT INTO github_connections(account,client_id,login,credential,repositories) VALUES($1,'env-token',$2,'environment',$3)
        ON CONFLICT(account) DO UPDATE SET client_id=excluded.client_id,login=excluded.login,credential=excluded.credential,repositories=excluded.repositories,checked=now()`,[account,user.login,JSON.stringify(repos)]);
      return {login:user.login,count:repos.length};
    },
    async start(account,clientId){
      secrets.requireKey();
      if(typeof clientId!=='string'||!/^\w{8,128}$/.test(clientId))fail(400,'Enter the GitHub App client ID.');
      for(const [id,f] of pending)if(f.expires<Date.now()||f.account===account)pending.delete(id);
      if(pending.size>=64)fail(429,'Too many GitHub sign-ins in progress.');
      const data=await form(login+'/device/code',{client_id:clientId});
      if(!data.device_code||!data.user_code)fail(400,'Enable device flow for this GitHub App.');
      const id=randomUUID(),interval=Math.max(5,data.interval||5);
      pending.set(id,{account,clientId,code:data.device_code,interval,next:Date.now()+interval*1000,expires:Date.now()+data.expires_in*1000});
      return {id,userCode:data.user_code,verificationUrl:'https://github.com/login/device',interval};
    },
    async poll(account,id){
      const flow=pending.get(id);
      if(!flow||flow.account!==account||flow.expires<=Date.now())fail(410,'GitHub sign-in expired. Connect again.');
      if(Date.now()<flow.next)return {pending:true,interval:flow.interval};
      flow.next=Date.now()+flow.interval*1000;
      const data=await form(login+'/oauth/access_token',{client_id:flow.clientId,device_code:flow.code,grant_type:'urn:ietf:params:oauth:grant-type:device_code'});
      if(data.error==='slow_down'){flow.interval+=5;flow.next=Date.now()+flow.interval*1000}
      if(['authorization_pending','slow_down'].includes(data.error))return {pending:true,interval:flow.interval};
      pending.delete(id);
      if(!data.access_token)fail(403,'GitHub authorization was declined or expired.');
      const user=await request(api+'/user',{headers:headers(data.access_token)}),repos=await repositories(data.access_token);
      await db.query(`INSERT INTO github_connections(account,client_id,login,credential,repositories) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(account) DO UPDATE SET client_id=excluded.client_id,login=excluded.login,credential=excluded.credential,repositories=excluded.repositories,checked=now()`,
      [account,flow.clientId,user.login,secrets.seal(data.access_token,account),JSON.stringify(repos)]);
      return {login:user.login,count:repos.length};
    },
    async refresh(account){
      const row=await connection(account),repos=await (row.client_id==='env-token'?tokenRepos:repositories)(row.token);
      const saved=await db.query('UPDATE github_connections SET repositories=$3,checked=now() WHERE account=$1 AND credential=$2',[account,row.credential,JSON.stringify(repos)]);
      if(!saved.rowCount)fail(409,'GitHub connection changed. Refresh again.');
      return {login:row.login,count:repos.length};
    },
    async disconnect(account){
      for(const [id,f] of pending)if(f.account===account)pending.delete(id);
      await db.query('DELETE FROM github_connections WHERE account=$1',[account]);
      return {};
    },
    async snapshot(account,id,check=false,pinnedCommit){
      if(pinnedCommit!==undefined&&!/^[0-9a-f]{40}$/.test(pinnedCommit))fail(400,'Supply a full Git commit SHA');
      if(!/^\d+$/.test(id))fail(400,'Invalid repository ID');
      const row=await connection(account);
      if(!row.repositories.some(r=>r.id===id))fail(409,'Refresh GitHub repositories before importing.');
      const auth=headers(row.token),repo=await request(api+'/repositories/'+id,{headers:auth});
      if(String(repo.id)!==id||!/^[-.\w]+\/[-.\w]+$/.test(repo.full_name))fail(409,'Repository identity changed.');
      const base=api+'/repos/'+repo.full_name,ref=await request(base+'/commits/'+encodeURIComponent(pinnedCommit??repo.default_branch),{headers:auth});
      if(!/^[a-f0-9]{40}$/.test(ref.sha))fail(502,'GitHub returned an invalid commit.');
      if(pinnedCommit&&ref.sha!==pinnedCommit)fail(409,'GitHub returned a different revision');
      if(check)return {name:repo.full_name,commit:ref.sha};
      const redirect=await http(base+'/zipball/'+ref.sha,{headers:auth,redirect:'manual',signal:AbortSignal.timeout(30000)});
      if(redirect.status!==302)fail(502,'GitHub could not prepare the repository archive.');
      const target=new URL(redirect.headers.get('location'));
      if(target.origin!=='https://codeload.github.com')fail(502,'Unexpected GitHub archive host.');
      const response=await http(target,{redirect:'error',signal:AbortSignal.timeout(180000)});
      if(!response.ok||Number(response.headers.get('content-length'))>maxZip)fail(502,'GitHub archive unavailable or over 128 MiB.');
      const chunks=[];let size=0;
      for await(const chunk of response.body){size+=chunk.length;if(size>maxZip)fail(413,'GitHub archive exceeds 128 MiB.');chunks.push(chunk)}
      return {name:repo.full_name,commit:ref.sha,...(pinnedCommit&&{pinned:true}),files:repoFiles(Buffer.concat(chunks))};
    }
  };
}

export function repoFiles(bytes){
  const files=[];let expanded=0;
  const entries=unzipSync(bytes,{filter:e=>{
    const path=e.name.split('/').slice(1).join('/');
    if(!path||path.endsWith('/'))return false;
    if(path.split('/').some(p=>!p||p==='.'||p==='..')||path.includes('\0'))fail(400,'Invalid path in repository snapshot.');
    if(files.length>=50000)fail(413,'Repository exceeds 50,000 files.');
    files.push({path,entry:e.name});
    if(e.originalSize>1500000)return false;
    expanded+=e.originalSize;
    if(expanded>256*1024*1024)fail(413,'Repository exceeds 256 MiB of extractable content.');
    return true;
  }});
  const decoder=new TextDecoder('utf-8',{fatal:true});
  return files.map(({path,entry})=>{
    const content=entries[entry];
    if(content&&!content.includes(0))try{return {path,text:decoder.decode(content)}}catch{}
    return {path};
  });
}

export async function saveRepository(db,account,repo,snapshot,keys=null,stopping=()=>false){
  const only=keys&&new Set(keys);
  const {name,commit,files}=snapshot,paths=[],outcomes=[];
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['github',account,repo])]);
    if(snapshot.pinned){
      await client.query('SELECT pg_advisory_xact_lock_shared(119734,2)');
      if((await client.query('SELECT phase FROM live_ingest_gate WHERE id FOR SHARE')).rows[0]?.phase!=='active')fail(409,'Live imports are paused');
    }
    for(const {path,text} of files){
      if(stopping())break;
      if(only&&!only.has(path))continue;
      paths.push(path);
      await client.query("SAVEPOINT repo_file");
      try{
      const id=createHash('sha256').update(JSON.stringify(snapshot.pinned?['github-revision',repo,commit,path]:['github',repo,path])).digest('hex');
      const url='https://github.com/'+name+'/blob/'+commit+'/'+path.split('/').map(encodeURIComponent).join('/');
      const source={project:name,repo,commit,path,origin:'GitHub',...(snapshot.pinned&&{pinned:true}),present:true,content:text===undefined?'metadata':'text'};
      const pages=[text??path];
      const existing=await client.query(`SELECT 1 FROM documents WHERE account=$1 AND id=$2
        AND folder_source->>'present'='true' AND folder_source->>'content'=$3 AND pages=$4::jsonb`,
        [account,id,source.content,JSON.stringify(pages)]);
      if(!existing.rowCount)await saveDocument(client,{account,title:path,kind:'github'},{id,url,pages,links:[]});
      await client.query('UPDATE documents SET folder_source=$3,url=$4,updated=now() WHERE account=$1 AND id=$2 AND (folder_source,url) IS DISTINCT FROM ($3::jsonb,$4::text)',[account,id,source,url]);
      outcomes.push({state:existing.rowCount?'unchanged':'imported',item:path});
      }catch(e){
        await client.query('ROLLBACK TO SAVEPOINT repo_file');
        outcomes.push({state:'failed',item:path,reason:'Could not store repository entry'});
      }
      await client.query('RELEASE SAVEPOINT repo_file');
    }
    if(!snapshot.pinned&&!only&&paths.length===files.length)await client.query(`UPDATE documents SET folder_source=folder_source||'{"present":false}',updated=now()
      WHERE account=$1 AND kind='github' AND folder_source->>'repo'=$2 AND folder_source->>'present'='true' AND NOT (folder_source ? 'pinned') AND NOT (folder_source->>'path'=ANY($3::text[]))`,[account,repo,paths]);
    await client.query('COMMIT');
    const imported=new Set(outcomes.filter(r=>r.state==='imported').map(r=>r.item));
    return {name,commit,outcomes,files:imported.size,textFiles:files.filter(f=>imported.has(f.path)&&f.text!==undefined).length};
  }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
