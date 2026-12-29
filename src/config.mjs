import {existsSync,readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {basename} from 'node:path';

export const defaultConfig=new URL('../config.yaml',import.meta.url);
export function readConfig(path=process.env.CORTEX_CONFIG||process.env.CORTEX_LLM_CONFIG||defaultConfig){
  const data=parse(readFileSync(path,'utf8'));
  if(!data || typeof data!=='object' || Array.isArray(data))throw Error('Expected a Cortex configuration mapping');
  return data;
}
const path=process.env.CORTEX_CONFIG||process.env.CORTEX_LLM_CONFIG;
export const config=(path||existsSync(defaultConfig))?readConfig(path||defaultConfig):{};
export function catalog({version,gpu,routes,tasks,localRuntime}){
  return {version,gpu,routes,tasks,...(localRuntime&&{localRuntime})};
}
export const allowedSettings=new Set(('HOST PORT HINDSIGHT_URL CORTEX_OPEN_UI_ORIGIN CORTEX_URL CORTEX_PROJECT CORTEX_ACCOUNT CORTEX_MCP_PROFILE CORTEX_LOG_FILE CORTEX_LOG_FILE_LEVEL CORTEX_LOG_CONSOLE_LEVEL CORTEX_LEASED_CHAT_URL CORTEX_EMBED_URL CORTEX_EMBED_REVISION CORTEX_EVIDENCE_SYNTHESIS CORTEX_MAINTENANCE_SCHEDULE CORTEX_REPLAY_CONTROL CORTEX_INBOX_ROOT CORTEX_MINIO_ENDPOINT CORTEX_MINIO_BUCKET CORTEX_MINIO_REGION CORTEX_HINDSIGHT_BANK CORTEX_HINDSIGHT_PROJECT CORTEX_HINDSIGHT_READ_ONLY CORTEX_DRIVE_PYTHON').split(' '));
for(const [key,value] of Object.entries(config.settings??{})){
  if(value===null && allowedSettings.has(key))continue;
  if(!allowedSettings.has(key)||!['boolean','number','string'].includes(typeof value))throw Error('Invalid application setting: '+key);
  process.env[key]=String(typeof value==='boolean'?Number(value):value);
}
const serviceLog=config.logFiles?.[basename(process.argv[1]??'')];
if(serviceLog)process.env.CORTEX_LOG_FILE=serviceLog;
