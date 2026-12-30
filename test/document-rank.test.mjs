import test from 'node:test';
import assert from 'node:assert/strict';
import {documentVotes,rankBatch} from '../src/web/document-rank.mjs';
import {groupChat} from '../src/ingestion/group-chat.mjs';
test('one vote per document per channel, unique in-batch citations, no containment or recursion',()=>{
  const hit=(record,passage)=>({kind:'document',record,passage});
  const documents=documentVotes(new Map([['fullText',[hit('x','1'),hit('x','2'),hit('y','3')]],['semantic',[hit('x','4')]]]));
  const records=['doc:x','doc:y','doc:z','doc:w','other'].map(id=>({id,metadata:{}}));
  const links=[['other','mentions','doc:z'],['other','references','doc:z'],['doc:z','mentions','doc:w'],['other','contains','doc:x']].map(([subject,predicate,object])=>({subject,predicate,object,status:'Stored reference'}));
  const rows=rankBatch(records,links,[records.at(-1)],[{project:'p',documents}]);
  assert.deepEqual(rows.map(r=>r.id),['doc:x','doc:z','doc:y']);
  assert.deepEqual(rows[0].votes.map(v=>v.passage),['1','4']);
  assert.deepEqual(rows[1].citers,['other']);
});
test('exchange spans resolve exactly, including long replies with headings',()=>{
  const body='Observed accuracy improved. '+'😀'.repeat(2000)+'\n## Follow-up\nMeasured again.';
  const rows=[{turn:'1',role:'user',body:'Run experiment A.'},{turn:'2',role:'assistant',body}];
  const groups=groupChat(rows);assert.equal(groups.length,2);
  const spans=groups.flatMap(n=>n.citations).filter(c=>c.turn==='2');
  assert.equal(spans.map(c=>body.slice(c.start,c.end)).join(''),body);
});
