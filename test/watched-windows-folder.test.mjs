import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {watchedPath,validFolder} from '../src/ingestion/watched-folders.mjs';
import {syncFiles} from '../src/ingestion/folder-files.mjs';

test('file enrollment accepts a Windows folder and keeps upload paths relative',()=>{
  const path=String.raw`E:\Programming\md_files`;
  assert.equal(watchedPath('files',path),'E:/Programming/md_files');
  assert.equal(watchedPath('files','notes\\reports'),'notes/reports');
  assert.equal(watchedPath('markdown',path),null);
  assert.equal(validFolder(path),false);
  for(const bad of ['E:/','E:relative','E:/../outside','//server/share','//?/E:/private','E:/NUL'])
    assert.equal(watchedPath('files',bad),null);
});

test('Windows worker reads the explicit folder and skips an unchanged rerun',{skip:process.platform!=='win32'},async t=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'cortex-watched-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'finding.md'),'fixture');
  const folder={folder:watchedPath('files',root),id:'1',account:'codex-w11'},cache={},uploads=[];
  for(let i=0;i<2;i++)assert.equal(await syncFiles(join(root,'unused-inbox'),folder,cache,async data=>uploads.push(data)),0);
  assert.deepEqual(uploads.map(u=>[u.path,Buffer.from(u.base64,'base64').toString()]),[['finding.md','fixture']]);
});
