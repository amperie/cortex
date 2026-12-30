import test from 'node:test';
import assert from 'node:assert/strict';
import {promptBuilder,evidenceBatches,summarizeBatches} from '../src/search/selection-batches.mjs';

const history=[{question:'Which run?',answer:'R1 scored 0.82'},{question:'Which metric?',answer:'Accuracy'}];
const builder=()=>promptBuilder({question:'Which records mention the same metric?'},{groups:[{count:157}],summaries:[]},history,6144);

test('all 157 sources reach leaf calls; reductions preserve history and original IDs',async()=>{
  const rows=Array.from({length:157},(_,i)=>({id:String(i+1),excerpt:'Accuracy: '+i}));
  const seen=[];
  const r=await summarizeBatches(rows,builder(),async(prompt,accept)=>{
    const data=JSON.parse(prompt.split('\n').at(-1));
    assert.deepEqual(data.conversation,history);
    if(data.evidence[0].excerpt)seen.push(...data.evidence.map(e=>e.id));
    const value={assessment:"supported",claims:[{text:'Selected evidence mentions accuracy.',citations:data.evidence.map(e=>e.id)}]};
    assert.equal(accept(value),true);
    assert.equal(accept({assessment:"supported",claims:[{text:'Unsupported',citations:['unselected']}]}),false);
    return {status:'completed',value,route:'local'};
  });
  assert.deepEqual(seen,rows.map(r=>r.id));assert.equal(r.leafBatches,14);
  assert.equal(r.reductions,2);assert.deepEqual(r.claims[0].citations,seen);
});

test('oversized evidence is split without losing content or Unicode characters',async()=>{
  const row={id:'42',record:{samples:'🌻'.repeat(5000)}};
  const b=builder(),parts=[];
  for await(const batch of evidenceBatches([row],b.fits)){
    assert.ok(b.fits(batch));parts.push(...batch);
  }
  assert.ok(parts.length>1);assert.ok(parts.every(p=>p.id==='42'));
  assert.deepEqual(JSON.parse(parts.map(p=>p.fragment).join('')),{record:row.record});
});

test('background-only batches cannot become a supported finding during synthesis',async()=>{
  const rows=Array.from({length:20},(_,i)=>({id:String(i),excerpt:'A replay was requested.'}));
  const result=await summarizeBatches(rows,builder(),async(prompt,accept)=>{
    const {evidence}=JSON.parse(prompt.split('\n').at(-1)),final=!!evidence[0].summary;
    const value={assessment:final?'supported':'insufficient',claims:[{text:'Replay was requested.',citations:[evidence[0].id]}]};
    assert.ok(accept(value));return {status:'completed',value};
  });
  assert.equal(result.assessment,'insufficient');
});

test('a failed batch never publishes a partial whole-set answer',async()=>{
  const rows=Array.from({length:30},(_,i)=>({id:String(i),excerpt:'abc'}));let calls=0;
  await assert.rejects(summarizeBatches(rows,builder(),async()=>{
    if(++calls===2)return {status:'pending',reason:'local unavailable'};
    return {status:'completed',value:{assessment:"supported",claims:[{text:'first batch',citations:['1']}]}};
  }),e=>e.receipt.reason==='local unavailable');
  assert.equal(calls,2);
});
