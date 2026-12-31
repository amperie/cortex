import {existsSync,readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {basename} from 'node:path';

export const defaultConfig=new URL('../config.yaml',import.meta.url);
export function readConfig(path=process.env.CORTEX_CONFIG||process.env.CORTEX_LLM_CONFIG||defaultConfig){
  const data=parse(readFileSync(path,'utf8'),{merge:true});
  if(!data || typeof data!=='object' || Array.isArray(data))throw Error('Expected a Cortex configuration mapping');
  // Translate explicit access restrictions in older installations without widening access.
  for(const [account,old] of Object.entries(data.guidanceLibraries??{})){
    data.accounts??={};
    const access=Object.fromEntries(Object.entries(old.projects??{}).map(([p,r])=>[p,r.readProjects??[]]));
    const restricted=Object.values(access).some(list=>!list.includes('*'));
    const {projects,...owner}=old;
    const policies=Object.fromEntries(Object.entries(projects??{}).map(([p,{readProjects,...policy}])=>[p,policy]));
    data.accounts[account]={...owner,projects:policies,...restricted&&{projectAccess:access},...data.accounts[account]};
  }
  delete data.guidanceLibraries;
  const discovery=data.investigation?.registry?.discover_sources;
  if(discovery?.adapter==='library_search')discovery.adapter='account_search';
  return data;
}
const path=process.env.CORTEX_CONFIG||process.env.CORTEX_LLM_CONFIG;
export const config=(path||existsSync(defaultConfig))?readConfig(path||defaultConfig):{};
export function catalog({version,gpu,routes,tasks,localRuntime,topicNaming}){
  // Existing installations keep their own model aliases and generation budgets.
  if(tasks?.answer_synthesis && !tasks.guidance){
    const limits=tasks.answer_synthesis;
    const aliases=Object.entries(routes).filter(([,r])=>r.outputs?.includes('cited_answer')&&r.context>=limits.maxInputTokens+limits.maxOutputTokens);
    const ordered=['local','openai'].map(p=>aliases.find(([,r])=>r.provider===p)?.[0]).filter(Boolean);
    if(ordered.length && routes[ordered[0]].provider==='local'){
      tasks={...tasks,guidance:{...limits,routes:ordered,maxAttempts:Math.min(limits.maxAttempts,ordered.length)}};
    }
  }
  if(tasks?.answer_synthesis && !tasks.search_assessment)tasks={...tasks,search_assessment:{...tasks.answer_synthesis}};
  if(tasks?.chat_summary && !tasks.default)tasks={...tasks,default:{...tasks.chat_summary}};
  return {version,gpu,routes,tasks,...(topicNaming&&{topicNaming}),...(localRuntime&&{localRuntime})};
}
export const allowedSettings=new Set(('HOST PORT CORTEX_LAN_UI_ORIGIN HINDSIGHT_URL CORTEX_OPEN_UI_ORIGIN CORTEX_URL CORTEX_PROJECT CORTEX_ACCOUNT CORTEX_MCP_PROFILE CORTEX_LOG_FILE CORTEX_LOG_FILE_LEVEL CORTEX_LOG_CONSOLE_LEVEL CORTEX_LEASED_CHAT_URL CORTEX_EMBED_URL CORTEX_EMBED_REVISION CORTEX_EVIDENCE_SYNTHESIS CORTEX_MAINTENANCE_SCHEDULE CORTEX_REPLAY_CONTROL CORTEX_INBOX_ROOT CORTEX_MINIO_ENDPOINT CORTEX_MINIO_BUCKET CORTEX_MINIO_REGION CORTEX_HINDSIGHT_BANK CORTEX_HINDSIGHT_PROJECT CORTEX_HINDSIGHT_READ_ONLY CORTEX_DRIVE_PYTHON').split(' '));
allowedSettings.add('CORTEX_NO_AUTH');
for(const [key,value] of Object.entries(config.settings??{})){
  if(value===null && allowedSettings.has(key))continue;
  if(!allowedSettings.has(key)||!['boolean','number','string'].includes(typeof value))throw Error('Invalid application setting: '+key);
  process.env[key]=String(typeof value==='boolean'?Number(value):value);
}
const serviceLog=config.logFiles?.[basename(process.argv[1]??'')];
if(serviceLog)process.env.CORTEX_LOG_FILE=serviceLog;
