import assert from 'node:assert/strict';
import test from 'node:test';
import {experimentRequest} from '../src/guidance/guidance-experiment.mjs';
import {distinctResearchPassages} from '../src/guidance/guidance-context.mjs';

test('experiment citations resolve only to exact spans supplied to inference',()=>{
  const passage={id:'17',record:'run',project:'lab',excerpt:'The held-out control scored 20. The donor scored 35.'};
  const answer={status:'proposed',hypothesis:'H',comparison:'C',decision:'D',limitation:'',evidence:['17.2']};
  const request=experimentRequest({},[passage],[],2048);
  assert.equal(request.accept(answer),true);
  assert.deepEqual(request.resolve(answer).evidence,[{id:'17',quote:'The donor scored 35.'}]);
  assert.equal(request.accept({...answer,evidence:[]}),false);
  assert.equal(request.accept({...answer,evidence:['17.3']}),false);
  assert.equal(experimentRequest({},[],[],2048).accept(answer),false);
  assert.equal(request.accept({...answer,status:'insufficient',evidence:[],limitation:'No result.'}),true);
});

test('repeated passages lose their extra slots across records and projects',()=>{
  const excerpt='A trial compares two measurements from a fixed set of observed runs with identical calibration and scoring rules.';
  const rows=[{id:1,excerpt},{id:2,excerpt:'Notes: '+excerpt.toUpperCase()},{id:3,excerpt:'An independent replication measured a different effect.'}];
  assert.deepEqual(distinctResearchPassages(rows).map(p=>p.id),[1,3]);
  assert.equal(distinctResearchPassages([20,35].map(score=>({excerpt:excerpt+' Score '+score}))).length,2);
});
