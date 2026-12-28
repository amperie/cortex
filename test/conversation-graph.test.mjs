import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationGraph} from '../src/acceptance.mjs';

test('graph folds message edges into the chat and keeps grouped knowledge and exact evidence',()=>{
  const chat='chat:c',turn=i=>'turn:'+JSON.stringify(['c',i]),file='file:1',group='knowledge:g';
  const records=new Map([chat,turn('a'),turn('b'),file,group].map(id=>[id,{id}]));
  const edges=[{subject:chat,predicate:'contains',object:group}];
  for(const id of ['a','b']){
    edges.push({subject:chat,predicate:'contains',object:turn(id)},
      {subject:turn(id),predicate:'mentions',object:file,evidence:[{locator:id}]});
  }
  const graph=conversationGraph(records,edges);
  assert.deepEqual(graph.records.map(r=>r.id),[chat,file,group]);
  assert.equal(graph.links.length,2);
  assert.deepEqual(graph.links[1],{subject:chat,predicate:'mentions',object:file,evidence:[{locator:'a'},{locator:'b'}]});
});
