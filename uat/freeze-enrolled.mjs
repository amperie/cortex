import {writeFile,readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {codex} from '../src/ingestion/sources.mjs';

// Freeze only already-enrolled, user-visible source turns before a destructive replay.
const [path,destination]=process.argv.slice(2);
const chat=await codex(path);
if(chat.id!=='01a24a1c-a2a8-71c1-bde6-c00805393421'||chat.project!=='E:\\Programming\\NURESA')throw Error('Unexpected enrolled source');
const index=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'session_index.jsonl');
try{
  for(const row of (await readFile(index,'utf8')).trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)))
    if(row.id===chat.id && row.thread_name)chat.title=row.thread_name;
}catch(e){if(e.code!=='ENOENT')throw e}
const turns=chat.turns.filter(t=>t.text?.trim() && t.text.length<1800 && !t.attachments?.length).slice(0,6);
if(!turns.length)throw Error('No source turns available');
const lines=[{type:'session_meta',payload:{id:chat.id,cwd:chat.project,thread_name:chat.title}},
  ...turns.map(t=>({type:'event_msg',payload:{type:'item_completed',item:{type:t.role==='user'?'UserMessage':'AgentMessage',
    id:t.id,content:[{type:'text',text:t.text}]}}}))];
const body=lines.map(l=>JSON.stringify(l)).join('\n')+'\n';
try{await writeFile(destination,body,{flag:'wx',mode:0o600});}
catch(e){if(e.code!=='EEXIST'||await readFile(destination,'utf8')!==body)throw e;}
console.log('Frozen source turns:',turns.length);
