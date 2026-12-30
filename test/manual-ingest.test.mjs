import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {queueManual,manualState} from '../src/ingestion/manual-ingest.mjs';

test('manual ingest validates source scope and destination, and serializes submissions',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cortex-ingest-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,'manual-sources.json'),JSON.stringify([{id:'feed',filter:'Project'},{id:'off',unavailable:'Disabled'},{id:'structured',optIn:true}]));
  const data={destination:'new',name:'ingest_test',sources:[{id:'feed',filter:' science '}]};
  for(const change of [{destination:'live'},{name:'postgres'},{sources:[]},{sources:[{id:'off'}]},{sources:[{id:'structured'}]},{sources:[null]},{sources:[{id:'missing'}]},{sources:[{id:'feed'},{id:'feed'}]}])
    await assert.rejects(queueManual(dir,{...data,...change}),{code:400});
  const results=await Promise.allSettled([queueManual(dir,data),queueManual(dir,data)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,409);
  assert.equal(JSON.parse(await readFile(join(dir,'manual-request'))).sources[0].filter,'science');
  assert.equal((await manualState(dir)).pending,true);
});
