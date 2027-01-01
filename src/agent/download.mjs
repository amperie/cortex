import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {zipSync} from 'fflate';

export async function agentDownload(config){
  const root=new URL('../../',import.meta.url),files={};
  async function add(path,name=path){files[name]=await readFile(new URL(path,root))}
  async function tree(path){
    for(const entry of await readdir(new URL(path,root),{withFileTypes:true})){
      const child=path+'/'+entry.name;
      if(entry.isDirectory())await tree(child);
      else if(entry.isFile())await add(child);
    }
  }
  for(const name of ['worker','config','logging','ingestion/attachments','ingestion/sources','ingestion/folder-files','ingestion/knowledge','ingestion/note-declaration','ingestion/markdown-source','ingestion/watched-folders'])await add('src/'+name+'.mjs');
  await add('src/agent/windows-agent.ps1','windows-agent.ps1');
  await add('src/agent/cortex.ico','cortex.ico');
  await add('src/agent/WindowsAgent.cs','WindowsAgent.cs');
  await add('src/ingestion/scan-changes.mjs');
  await add('src/agent/mac-agent.sh','mac-agent.sh');
  await add('src/agent/upload-now.mjs','upload-now.mjs');
  await add('src/agent/README.md','README.md');
  for(const pkg of ['fflate','yaml'])await tree('node_modules/'+pkg);
  const hash=createHash('sha256');
  for(const name of Object.keys(files).sort())hash.update(name+'\0').update(createHash('sha256').update(files[name]).digest());
  const {version}=JSON.parse(await readFile(new URL('package.json',root)));
  const build=version+'+'+hash.digest('hex').slice(0,12);
  files['VERSION.txt']=Buffer.from(build+'\n');
  files['WindowsAgent.cs']=Buffer.from(files['WindowsAgent.cs'].toString().replace('development-build',build));
  files['worker.json']=Buffer.from(JSON.stringify(config,null,2));
  return zipSync(files);
}
