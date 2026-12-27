import {createWriteStream,mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';

const levels=['DEBUG','INFO','WARN','ERROR'];
function threshold(key){
  const level=(process.env[key]??'INFO').toUpperCase();
  if(!levels.includes(level)) throw Error('Invalid '+key+' (use DEBUG, INFO, WARN or ERROR)');
  return levels.indexOf(level);
}
const fileLevel=threshold('CORTEX_LOG_FILE_LEVEL'),consoleLevel=threshold('CORTEX_LOG_CONSOLE_LEVEL');
const path=process.env.CORTEX_LOG_FILE||join(homedir(),'.cortex','logs','cortex.log');
let stream,fileFailed=false;
function fileError(){
  fileFailed=true;
  process.stderr.write('Cortex file logging unavailable; check CORTEX_LOG_FILE permissions and disk space.\n');
}
function emit(rank,event,fields){
  if(rank<Math.min(fileLevel,consoleLevel))return;
  const line=JSON.stringify({time:new Date().toISOString(),level:levels[rank],event,...fields})+'\n';
  if(rank>=consoleLevel)process.stderr.write(line);
  if(rank>=fileLevel && !fileFailed){
    try{
      if(!stream){
        mkdirSync(dirname(path),{recursive:true,mode:0o700});
        stream=createWriteStream(path,{flags:'a',mode:0o600}).on('error',fileError);
      }
      stream.write(line);
    }catch{fileError();}
  }
}
export const log=Object.fromEntries(levels.map((level,i)=>[level.toLowerCase(),(event,fields)=>emit(i,event,fields)]));
