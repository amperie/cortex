import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const [origin,database,directory]=process.argv.slice(2);
if(!directory)throw Error('Usage: node full.mjs ORIGIN live|DATABASE NEW_OUTPUT_DIRECTORY');
const output=resolve(directory);
mkdirSync(output,{recursive:false});
const log=phase=>join(output,phase+'.jsonl');
function execute(script,args){
 const path=fileURLToPath(new URL(script,import.meta.url));
 const child=spawnSync(process.execPath,[path,...args],{stdio:'inherit'});
 if(child.error)throw child.error;
 if(child.status!==0)throw Error(script+' exited with '+child.status);
}
const phases=['inventory',...(database==='live'?['live-projects']:[]),'topics','reasoning','pairs','main','followups','sources','settle'];
for(const phase of phases){
 console.log('Running '+phase);
 const inputs=phase==='settle'?['main','pairs','followups']:['followups','sources'].includes(phase)?['main']:[];
 execute('run.mjs',[origin,database,log(phase),...(phase==='main'?[]:[phase]),...inputs.map(log)]);
}
execute('assess.mjs',[join(output,'report'),...phases.map(log).filter(existsSync)]);
