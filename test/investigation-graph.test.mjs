import test from 'node:test';
import assert from 'node:assert/strict';
import {findPaths} from '../src/investigation/investigation-graph.mjs';
const limits={maxPaths:3,maxHops:3,maxExpansions:8};
const edges=[['a','b','chat'],['c','b','doc'],['a','c',null]].map(([subject,object,source])=>({subject,object,predicate:'mentions',evidence:source?[source]:[]}));
const neighbors=async node=>({edges:edges.filter(e=>[e.subject,e.object].includes(node)),truncated:false});
test('path returns independently evidenced forward and reverse hops',async()=>{
 const r=await findPaths('a','c',limits,neighbors);assert.deepEqual(r.paths.map(p=>p.map(e=>[e.traversal,e.evidence])),[[['forward',['chat']],['reverse',['doc']]]]);
});
test('unsupported shortcuts and traversal beyond the hop budget are excluded',async()=>{
 const r=await findPaths('a','c',{...limits,maxHops:1},neighbors);assert.equal(r.paths.length,0);assert(r.truncated);
});
