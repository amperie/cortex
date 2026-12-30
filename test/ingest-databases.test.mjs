import test from 'node:test';
import assert from 'node:assert/strict';
import {databaseUrl,canBrowse} from '../src/maintenance/ingest-databases.mjs';
test('database selection only substitutes a validated database name',()=>{
  const url=new URL(databaseUrl('postgresql://app@localhost:5433/cortex?sslmode=require','ingest_run_a'));
  assert.equal(url.pathname,'/ingest_run_a');assert.equal(url.host,'localhost:5433');assert.equal(url.searchParams.get('sslmode'),'require');
  for(const name of ['postgres','../cortex','ingest_x?host=other','ingest_'+ 'z'.repeat(57)])assert.throws(()=>databaseUrl(url,name));
});
test('archived review admits retrieval and denies ingestion or editing',()=>{
  for(const path of ['analysis-review','inspect','graph','passage','original','evidence/get','evidence/passages'])assert.equal(canBrowse('POST','/api/'+path),true);
  for(const path of ['document','rule','import','link','import-control','evidence/ask'])assert.equal(canBrowse('POST','/api/'+path),false);
});
