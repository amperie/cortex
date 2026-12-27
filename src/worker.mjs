import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {scan} from './sources.mjs';
const conf=JSON.parse(await readFile(process.argv[2],'utf8'));
const probe=process.argv.includes('--probe');
const url=conf.url&&new URL(conf.url);
if(!probe&&(!process.env.WORKER_TOKEN||!url||url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname)))throw Error('Configure HTTPS (or localhost) and WORKER_TOKEN');
const state=resolve(conf.checkpoint||'worker-checkpoint.json');
let cache={};if(!probe){try{cache=JSON.parse(await readFile(state));}catch(e){if(e.code!=='ENOENT')throw e;}}
async function api(path,body){
 const r=await fetch(new URL('/api/'+path,url),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+process.env.WORKER_TOKEN,'Content-Type':'application/json'},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(35000)});
 if(!r.ok)throw Error('Server returned '+r.status);return r.json();
}
async function save(){await mkdir(dirname(state),{recursive:true});await writeFile(state+'.tmp',JSON.stringify(cache),{mode:0o600});await rename(state+'.tmp',state);}
async function upload(chat,account,revision){
 let batch=[],size=0;
 const flush=async complete=>{await api('import',{account,id:chat.id,revision,turns:batch,complete});batch=[];size=0;};
 for(const t of chat.turns){
 const n=Buffer.byteLength(JSON.stringify(t));
 if(n>1900000)throw Error('Turn exceeds upload limit');
 if(batch.length>=400||size+n>1900000)await flush(false);
 batch.push(t);size+=n;
 }await flush(true);
}
async function cycle(){
 let revision;
 for(const feed of conf.feeds){
 let chats=0,turns=0,errors=0;
 try{
 if(!probe){const p=await api('policy',{account:feed.account});revision=p.revision;await api('policy',{account:feed.account,ack:revision});}
 for await(const chat of scan(feed)){
 if(chat.failure){errors++;continue;}chats++;turns+=chat.turns.length;
 if(probe)continue;
 const {turns:messages,...metadata}=chat;
 const policy=await api('discover',{account:feed.account,...metadata});
 const key=JSON.stringify([feed.account,chat.id]);
 if(policy.effective!=='include'){delete cache[key];continue;}
 const signature=createHash('sha256').update(JSON.stringify(messages)).digest('hex')+':'+policy.revision;
 if(cache[key]!==signature){await upload(chat,feed.account,policy.revision);cache[key]=signature;}
 }
 }catch(e){errors++;console.error(feed.kind,e.code||e.message);}
 console.log(JSON.stringify({feed:feed.kind,chats,visibleMessages:turns,errors}));
 if(errors&&(probe||process.argv.includes('--once')))process.exitCode=1;
 }if(!probe)await save();return revision;
}
do{
 const revision=await cycle();if(probe||process.argv.includes('--once'))break;
 try{await api('watch?revision='+encodeURIComponent(revision));}catch{await new Promise(r=>setTimeout(r,10000));}
}while(true);
