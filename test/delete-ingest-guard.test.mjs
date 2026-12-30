import test from 'node:test';
import assert from 'node:assert/strict';
import {deleteIngest} from '../src/maintenance/delete-ingest.mjs';

test('delete refuses the live database, unregistered databases and active imports before cleanup',async()=>{
  const name='ingest_test';
  for(const [run,code] of [[{status:'ready',live:name},403],[undefined,404],[{status:'loading',live:'cortex'},409]]){
    const client={release(){},async query(sql){
      assert.match(sql,/^SELECT /);
      return {rows:sql.includes('FROM ingest_runs')&&run?[run]:[]};
    }};
    await assert.rejects(deleteIngest({connect:async()=>client},'',{name,confirm:name}),{code});
  }
  await assert.rejects(deleteIngest(null,'',{name:'cortex',confirm:'cortex'}),{code:400});
});
