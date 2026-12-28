// Redirect provider traffic only inside the isolated browser test process.
import child from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {fileURLToPath} from 'node:url';
const original=globalThis.fetch, upstream=process.env.DRIVE_FIXTURE;
globalThis.fetch=(url,options)=>original(String(url).replace(/^https:\/\/(?:oauth2|www)\.googleapis\.com\//,upstream+'/'),options);
const spawn=child.spawn;
child.spawn=function(command,args,...rest){
  if(args?.[1]==='--oauth-stdin'){
    args=[fileURLToPath(new URL('provider.py',import.meta.url)),upstream,...args];
  }
  return spawn.call(this,command,args,...rest);
};
syncBuiltinESMExports();
