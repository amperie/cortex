import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

test('assessment is opt-in, uses returned IDs and opens the cited source',async()=>{
  const el=(tag,textContent)=>({tag,textContent,children:[],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}});
  const requests=[],opened=[];
  const api=async(path,body)=>{
    requests.push([path,body]);
    if(path.endsWith('/select'))return {selection:'set',count:1};
    if(path.endsWith('/ask'))return {id:'job'};
    return {state:'completed',result:{assessment:'partial',claims:[{text:'One benchmark improved.',citations:['42']}]}};
  };
  const create=vm.runInNewContext(readFileSync(new URL('../src/web/result-assessment.js',import.meta.url),'utf8')+'\nresultAssessment',{api,el});
  const panel=el('section'),toggle={checked:false};
  const assessment=create(panel,toggle);
  await assessment.show('a','home','Did it improve?',[{project:'source',passage:'42'}],null,(...args)=>opened.push(args));
  assert.equal(requests.length,0);
  toggle.checked=true;await toggle.onchange();
  assert.deepEqual(Array.from(requests[0][1].passages),['42']);
  assert.equal(requests[1][1].question,'Did it improve?');
  assert.equal(requests[1][1].assess,true);
  assert.ok(requests.every(([,body])=>body.project==='source'));
  panel.children[1].children[1].children[1].onclick();
  assert.deepEqual(opened,[['42',true,'source']]);
  toggle.checked=false;await toggle.onchange();
  assert.equal(panel.hidden,true);
  assert.equal(requests.length,3);
});
