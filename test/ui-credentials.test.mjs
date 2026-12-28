import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

test('Cortex pages and the capture extension never prompt for or send a bearer token',async()=>{
  for(const dir of ['src','extension']){
    for(const entry of await readdir(dir)){
      if(!/\.(html|js)$/.test(entry))continue;
      const path=dir+'/'+entry;
      assert.doesNotMatch(await readFile(path,'utf8'),
        /(?:administrator|admin|access|bearer|import)\s+token|authorization\s*['"]?\s*:\s*['"]bearer\s|<input\b[^>]*(?:id|name)=["'][^"']*token/i,
        path);
    }
  }
});
