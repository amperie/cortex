import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {codex} from '../src/ingestion/sources.mjs';

const root=path.join(os.homedir(),'.codex'),dest=process.argv[2];
const db=new DatabaseSync('file:'+path.join(root,'state_5.sqlite').replaceAll('\\','/')+'?immutable=1',{readOnly:true});
const index=new Map(fs.readFileSync(path.join(root,'session_index.jsonl'),'utf8').trim().split(/\r?\n/).map(l=>JSON.parse(l)).map(r=>[r.id,r.thread_name]));
const threads=db.prepare("select id,cwd,rollout_path,name,title from threads where source in ('vscode','cli')").all();
const counts={};
const baseline=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3],'utf8')):null;
const enrolled=process.argv[4]?new Set(JSON.parse(fs.readFileSync(process.argv[4],'utf8')).map(p=>p.project)):null;
  for(const [name,pattern,target] of [['nuresa',/\\nuresa$/i,20],['agent_swarm',/\\agent_swarm$/i,10],['neuralsignal',/\\neuralsignal\\neuralsignal$/i,10],['franki',/\\(?:frankirepos|franki|franki-iac|franki-qa|franki-ios|franki-otel)$/i,10]]){
    const candidates=[];
    const existing=new Set(Object.keys(baseline||{}).filter(p=>p.startsWith('real/'+name+'/')).map(p=>path.basename(p,'.jsonl').replace(/^rollout-/,'')));
    const wanted=baseline?existing.size:target;
    if(!wanted)throw Error('Missing baseline for '+name);
    for(const r of threads.filter(r=>pattern.test(r.cwd))){
      if(existing.has(r.id))continue;
      if(enrolled && !enrolled.has(r.cwd.replace(/^\\\\\?\\/,'')))continue;
      if(r.id==='01a24a1c-a2a8-71c1-bde6-c00805393421')continue; // The enrolled pilot already has a frozen source.
      const title=index.get(r.id)||r.name||r.title;
      if(!title||/exploit|penetration|cryptanaly|attack|password|credential|private key/i.test(title))continue;
      let f=r.rollout_path;if(!fs.existsSync(f)){
        if(!fs.existsSync(f+'.zst'))continue;
        f+='.zst';
      }
      const chat=await codex(f);if(!chat||chat.id!==r.id)continue;
      const turns=chat.turns.filter(t=>t.text&&!t.id.startsWith('artifact-'));
      if(!turns.some(t=>t.role==='user')||!turns.some(t=>t.role==='assistant')||turns.some(t=>/-----BEGIN [^\n]*PRIVATE KEY-----|(?:sk-|ghp_)[A-Za-z0-9_-]{23,}|AKIA[0-9A-Z]{16}/.test(t.text)))continue;
      candidates.push({id:r.id,project:r.cwd.replace(/^\\\\\?\\/,''),title:title.slice(0,1024),turns});
    }
    const selected=[],seen=new Set();
    for(const c of candidates.sort((a,b)=>a.turns.length-b.turns.length)){
      if(seen.has(c.title))continue;seen.add(c.title);selected.push(c);if(selected.length===wanted)break;
    }
    const out=path.join(dest,name);fs.mkdirSync(out,{recursive:true});
    for(const c of selected){
      const lines=[{type:'session_meta',payload:{id:c.id,cwd:c.project,thread_name:c.title}},...c.turns.map(t=>({type:'event_msg',payload:{type:'item_completed',item:{type:t.role==='user'?'UserMessage':'AgentMessage',id:t.id,content:[{type:'text',text:t.text}]}}}))];
      fs.writeFileSync(path.join(out,'rollout-'+c.id+'.jsonl'),lines.map(x=>JSON.stringify(x)).join('\n')+'\n');
    }
    counts[name]=[selected.length,selected.reduce((n,c)=>n+c.turns.length,0)];
  }
console.log(counts);
