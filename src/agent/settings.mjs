import {posix,win32} from 'node:path';

export function agentDefaults(device,account,url){
  return {device,account,url,codexHome:'',inboxRoot:'',checkpoint:'',pollSeconds:25,enabled:true,pickerEnabled:true,foldersEnabled:true,startAtLogin:true};
}
export function validateSettings(input,accounts){
  const validPath=p=>typeof p==='string'&&p.length<=2048&&!/[\x00-\x1f]/.test(p)&&(!p||posix.isAbsolute(p)||win32.isAbsolute(p));
  let url;
  try{url=new URL(input.url)}catch{}
  if(!accounts.includes(input.account)||!url||!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
    ![input.codexHome,input.inboxRoot,input.checkpoint].every(validPath)||!Number.isInteger(input.pollSeconds)||input.pollSeconds<5||input.pollSeconds>300||
    !['enabled','pickerEnabled','foldersEnabled','startAtLogin'].every(k=>typeof input[k]==='boolean'))
    throw Object.assign(Error('Check the enrolled workspace, server URL, absolute paths and 5–300 second scan interval'),{code:400});
  return Object.fromEntries(Object.keys(agentDefaults()).map(k=>[k,k==='url'?url.origin:input[k]]));
}
export function packageConfig(s){
  return {managed:true,device:s.device,url:s.url,pickerAccount:s.account,inboxAccounts:[s.account],feeds:[],codexHome:s.codexHome,inboxRoot:s.inboxRoot,checkpoint:s.checkpoint,pollSeconds:s.pollSeconds,startAtLogin:s.startAtLogin};
}
