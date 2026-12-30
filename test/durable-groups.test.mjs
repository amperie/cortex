import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceUnits,resolveGroups} from '../src/ingestion/durable-groups.mjs';
test('durable group citations reopen exact spans across speakers',()=>{
  const turns=[{turn:'q',role:'user',body:'Use an unseen cohort.'},{turn:'r',role:'assistant',body:'Observed A. Observed B 😀.'}];
  const units=evidenceUnits(turns),g={label:'Use a held-out cohort',category:'method',ids:[1,3]};
  const [group]=resolveGroups({groups:[g]},units);
  assert.equal(group.category,'Methods');
  assert.deepEqual(group.citations.map(c=>turns.find(t=>t.turn===c.turn).body.slice(c.start,c.end)),[units[0].text,units[2].text]);
  assert.equal(resolveGroups({groups:[{...g,ids:[999]}]},units),null);
  assert.equal(resolveGroups({groups:[{...g,category:'constructor'}]},units),null);
});

test('an attachment placeholder supplies no durable evidence',()=>assert.deepEqual(evidenceUnits([{turn:'output',role:'assistant',body:'[Generated file]'}]),[]));
