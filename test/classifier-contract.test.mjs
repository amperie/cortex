import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisPrompt,decisionFor} from '../src/shadow.mjs';
test('model references select exact source spans, including repeated passages by number',()=>{
 const text='Baseline held.  Baseline held.\nThe control failed.';
 const spans=JSON.parse(analysisPrompt('',null,{text}).split('\n').at(-1)).target.passages;
 assert.equal(spans.length,3);
 for(const passage of [3,'3','The control failed.']){
   const d=decisionFor({label:5,passage},text);assert.equal(d.reason,'negative_result');
   assert.equal(text.slice(d.start,d.end),'The control failed.');
 }
 assert.equal(decisionFor({label:2,passage:'Baseline held.'},text),null);
 assert.equal(decisionFor({label:8,passage:1},text),null);
 assert.equal(decisionFor({label:3,passage:0},text),null);
 assert.equal(decisionFor({label:0,passage:0},text).decision,'skip');
});
test('numeric measurements and dotted file names survive passage selection',()=>{
 const text='Score 0.82 from results.json. Compare baseline.';
 const span=decisionFor({label:2,passage:1},text);
 assert.equal(text.slice(span.start,span.end),'Score 0.82 from results.json.');
});
