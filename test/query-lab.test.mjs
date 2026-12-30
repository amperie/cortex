import test from 'node:test';
import assert from 'node:assert/strict';
import {methods,requestBody} from '../src/web/query-methods.mjs';
const build=(id,v={})=>requestBody(methods.find(m=>m.id===id),'account','project',v);
test('query tabs send distinct strategies and exact API arguments',()=>{
 assert.equal(new Set(methods.map(m=>m.id)).size,methods.length);
 assert.deepEqual(build('vectors',{query:' arithmetic '}),{account:'account',project:'project',strategy:'vector',query:'arithmetic'});
 assert.deepEqual(build('guidance',{mode:'experiment',provider:'local',references:'[{"locator":"12","revision":"4"}]'}).references,[{locator:'12',revision:'4'}]);
 assert.deepEqual(build('summary',{selection:'set'}),{account:'account',project:'project',question:'Summarize this selection',selection:'set'});
 assert.deepEqual(build('search_graph',{from:'a',to:'b'}),{account:'account',project:'project',tool:'search_graph',args:{from:'a',to:'b'}});
 assert.deepEqual(build('search_arxiv',{query:'retrieval'}),{account:'account',project:'project',tool:'search_arxiv',args:{query:'retrieval'},public_query:'retrieval'});
 assert.deepEqual(build('document',{id:'report',page:'2'}),{account:'account',id:'report',page:2});
 assert.throws(()=>build('original',{}));
});
