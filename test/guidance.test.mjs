import test from 'node:test';
import assert from 'node:assert/strict';
import {entries,parseBrief,resolveGuidance,revise} from '../src/guidance/guidance.mjs';
import {observedTraits} from '../src/guidance/guidance-context.mjs';

test('account enrollment, approval, exceptions and ambiguous overrides',async()=>{
  const db={query:async()=>({rows:[]})},rules=await entries(db,'owner',true);
  assert.deepEqual(await entries(db,'other',false),[]);
  const special={...rules[0],id:'local',project:'P',overrides:'concise',text:'Use descriptive examples.'};
  rules.push(special,{...special,id:'draft',status:'proposed'});
  const lookup=p=>resolveGuidance(rules,p,new Set());
  assert.deepEqual(lookup('P').instructions.map(r=>r.id),['local']);
  assert.deepEqual(lookup('Q').instructions.map(r=>r.id),['concise']);
  rules.push({...special,id:'other-local',text:'Use terse examples.'});
  assert.equal(lookup('P').conflicts[0].standard,'concise');assert.equal(lookup('P').instructions.length,0);
});
test('task changes, negative constraints and unknowns stay distinct',()=>{
  const traits=(project_brief,task,more)=>observedTraits(parseBrief({project_brief,task,...more}));
  assert(traits('Headless today','Add a dashboard').has('ui'));
  assert(!traits('Dashboard design','Build a service',{constraints:['Must stay headless']}).has('ui'));
  assert(!traits('CLI service','Implement storage',{unknowns:['Do we need a plugin dashboard?']}).has('ui'));
  assert(traits('Fixed-purpose dashboard today','Add adapters for shared workflows').has('extensions'));
  assert.throws(()=>parseBrief({project_brief:'missing task'}));
});
test('edits require valid strength and a matching revision',async()=>{
  await assert.rejects(revise({},'owner',{id:'s',revision:-1}),e=>e.code===400);
  const db={query:async()=>({rows:[],rowCount:0})};
  await assert.rejects(revise(db,'owner',{id:'s',revision:1,entry:{text:'Keep it small.',project:null,
    requires:[],sources:[],strength:'recommendation',status:'approved'}}),e=>e.code===409);
});
test('deployment is an owner instruction across projects, including without inference',async()=>{
  const rules=await entries({query:async()=>({rows:[]})},'owner',true);
  for(const [project,task] of [['Quorum','Deploy the release'],['Researcher','Add systemctl support']]){
    const result=resolveGuidance(rules,project,observedTraits({project_brief:'Worker and API',task}));
    const rule=result.instructions.find(r=>r.id==='deployment');
    for(const phrase of ['Never connect directly','pushing to Git','install, up and down scripts','build the app','register its Docker images','top-level systemd unit that starts and stops all'])assert(rule.text.includes(phrase));
    assert.equal(rule.sources[0].line,1114);
  }
  assert(!resolveGuidance(rules,'Quorum',observedTraits({project_brief:'Dashboard',task:'Change icons'})).instructions.some(r=>r.id==='deployment'));
});
