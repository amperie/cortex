import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {operations} from '../src/mcp-operations.mjs';

test('every API route and evidence operation has a named MCP binding',async()=>{
  const read=name=>readFile(new URL('../src/'+name,import.meta.url),'utf8');
  const [api,evidence,mcp]=await Promise.all(['server.mjs','search/evidence.mjs','evidence-mcp.mjs'].map(read));
  const routes=new Set([...api.matchAll(/["']\/api\/([a-z-]+)\??["']/g)].map(m=>m[1]));
  assert.deepEqual(new Set(operations.map(o=>o[3])),routes);
  const drive=operations.filter(o=>o[3]==='drive');
  assert.deepEqual(drive.map(o=>[o[0],o[1],o[2]]),
    ['status','setup','start','claim','folders','connect','disconnect'].map(action=>
      ['admin','drive_'+action,['start','status'].includes(action)?'GET':'POST']));
  const handlers=new Set([...evidence.matchAll(/op==='([a-z]+)'/g)].map(m=>m[1]));
  for(const match of api.matchAll(/if\(operation==='([a-z-]+)'/g))handlers.add(match[1]);
  const bindings=new Set([...mcp.matchAll(/register\('[\w]+','([\w-]+)'/g)].map(m=>m[1]));
  assert.deepEqual(bindings,handlers);
});
