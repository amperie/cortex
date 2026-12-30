import test from 'node:test';
import assert from 'node:assert/strict';
import {graphHierarchy} from '../src/web/graph-hierarchy.mjs';

test('mixed folder and chat hierarchies have distinct levels and deduplicated child counts',()=>{
 const nodes='project chat group file folder doc orphan'.split(' ').map(id=>({id}));
 const edge=(subject,object,predicate='contains',status='Stored reference')=>({subject,object,predicate,status});
 const h=graphHierarchy(nodes,[edge('project','chat'),edge('chat','group'),edge('chat','file','uploaded'),
   edge('chat','file','generated'),edge('folder','doc'),edge('project','doc','references'),edge('doc','orphan','contains','Suggested')]);
 assert.deepEqual(h.levels.map(rows=>rows.map(r=>r.id)),[['project','folder'],['chat','doc'],['group','file']]);
 assert.equal(h.children.get('chat').size,2);
 assert.deepEqual(h.unplaced.map(r=>r.id),['orphan']);
});

test('shared children use minimum root depth and disconnected cycles remain discoverable',()=>{
 const nodes=[...'abcdef'].map(id=>({id}));
 const links=['ab','ac','bc','cd','dc','ef','fe'].map(([subject,object])=>({subject,object,predicate:'contains'}));
 const h=graphHierarchy(nodes,links);
 assert.deepEqual(h.levels.map(rows=>rows.map(r=>r.id)),[['a'],['b','c'],['d']]);
 assert.deepEqual(h.unplaced.map(r=>r.id),['e','f']);
});

test('knowledge rollups preserve multi-chat categories and share exact evidence spans',async()=>{
 const {knowledgeHierarchy}=await import('../src/web/graph-hierarchy.mjs');
 const citation={chat:'c',turn:'1',start:0,end:4,excerpt:'text'};
 const records=['a','b'].map(id=>({id:'knowledge:'+id,label:id,metadata:{category:'Findings',citations:[citation]}}));
 records.push({id:'chat:c',metadata:{project:'research'}});
 const links=records.slice(0,2).map(r=>({subject:'chat:c',predicate:'contains',object:r.id}));
 const h=knowledgeHierarchy(records,links);
 assert.deepEqual(h.levels.map(l=>l.length),[1,1,2,1]);
 assert.equal(h.levels[1][0].label,'Findings');
 assert.deepEqual(h.levels[3][0].metadata.citations,[citation]);
 assert.deepEqual(knowledgeHierarchy([],[]).levels,[]);
});
import {graphSlice} from '../src/web/graph-hierarchy.mjs';

test('all relationships span every level and individual levels show connected context',()=>{
  const records=Array.from({length:70},(_,i)=>({id:String(i)}));
  const links=records.slice(1).map((r,i)=>({subject:String(i),object:r.id,predicate:'contains'}));
  links.push({subject:'33',object:'35',predicate:'references'});
  const hierarchy=graphHierarchy(records,links);
  assert.equal(graphSlice(records,links,hierarchy.nodes,false).links.length,70);
  const middle=graphSlice(hierarchy.levels[34],links,hierarchy.nodes,true);
  assert.deepEqual(new Set(middle.rows.map(r=>r.id)),new Set(['33','34','35']));
  assert.equal(middle.links.length,3);
  for(const index of [0,69])assert.equal(graphSlice([records[index]],links,hierarchy.nodes,true).links.length,1);
});
