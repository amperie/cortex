import test from 'node:test';
import assert from 'node:assert/strict';
import {checkReasoning} from '../src/investigation/investigation-quality.mjs';

const claims=[{kind:'observation',text:'A improved accuracy.',sources:['E1']}];
const check={index:0,unsupportedPremise:'',basis:'The measured improvement is explicit.',sources:['E1']};
const verdict={checks:[check],answersQuestion:true,reason:'The comparison isolates the intervention.'};
const run=value=>checkReasoning({question:'What improved accuracy?',claims,sources:{E1:'A improved accuracy.'},experiment:false,infer:async()=>value});
test('quality gate requires a supported check for every claim and an adequate comparison',async()=>{
 assert((await run(verdict)).passed);
 for(const v of [undefined,{...verdict,answersQuestion:false},{...verdict,checks:[]},{...verdict,checks:[check,check]},
   {...verdict,checks:[{...check,sources:[]}]},{...verdict,checks:[{...check,sources:['E2']}]},{...verdict,checks:[{...check,unsupportedPremise:'A improved accuracy.'}]}]){
   assert.equal((await run(v)).passed,false);
 }
});
test('a novel proposal can pass on the brief alone while a confounded comparison is withheld',async()=>{
 const proposal={kind:'proposal',text:'Compare real and shuffled packets on the same recipient.',sources:[]};
 const evaluation={...verdict,checks:[{...check,sources:[]}]};
 for(const answersQuestion of [true,false]){
   const result=await checkReasoning({question:'Does the donor matter?',claims:[proposal],sources:{},experiment:true,infer:async()=>({...evaluation,answersQuestion})});
   assert.equal(result.passed,answersQuestion);
 }
});
