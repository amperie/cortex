import test from 'node:test';
import assert from 'node:assert/strict';
import {graph} from '../src/ingestion/knowledge.mjs';

test('topic graph preserves mixed source paths and skips incomplete folder metadata',async()=>{
  const sources={
    file:{folderId:'local',folder:'Notes',filingHierarchy:['Lab'],hierarchy:['old']},
    drive:{folderId:'drive:1',folder:'Reports',origin:'Drive',hierarchy:[]},
    code:{repo:'7',project:'org/repo',path:'src/data set/main.py'},
    root:{repo:'7',project:'org/repo',path:'README.md'},
    pinned:{repo:'7',project:'org/repo',path:'README.md',pinned:true,commit:'a'.repeat(40)},
    invalid:{repo:'7',project:'org/repo',path:'../README.md'},
    other:{repo:'8',project:'org/other',path:'src/main.py'},
    missing:{},bad:{folderId:'bad',hierarchy:[null]},withdrawn:{repo:'7',path:'old',present:false}
  };
  const docs=Object.entries(sources).map(([id,s])=>({id,title:id,links:[],source:{present:true,...s}}));
  const {nodes,links}=await graph({query:async sql=>({rows:sql.includes('to_jsonb(documents)')?docs:[]})},'a');
  const parent=id=>links.find(e=>e.predicate==='contains'&&e.object===id)?.subject;
  assert.equal(parent('doc:file'),'folder:local/Lab');
  assert.equal(nodes[parent('doc:drive')],'Reports');
  assert.equal(nodes[parent('doc:root')],'org/repo');
  assert.equal(nodes[parent('doc:pinned')],'org/repo@'+'a'.repeat(40));
  assert.equal(nodes[parent('doc:code')],'data set');
  assert.equal(parent(parent(parent('doc:code'))),parent('doc:root'));
  assert.notEqual(parent(parent('doc:code')),parent('doc:other'));
  for(const id of ['missing','bad','withdrawn','invalid']){
    assert.equal(nodes['doc:'+id],id);
    assert.equal(parent('doc:'+id),undefined);
  }
});
import {discover,groupItems,hierarchy,unit} from '../src/search/topic-clusters.mjs';
test('graph edges distinguish source overlap from centroid similarity at each level',()=>{
 const leaf=(id,angle,sources)=>({id,members:sources.map((s,i)=>({...item(id+i,angle,s),label:s}))});
 const graph={};
 hierarchy([leaf('a',0,['same','same','left']),leaf('b',2,['same','right']),leaf('c',.1,['third'])],{middle:.98,broad:.3},graph);
 const [edge]=graph.narrow.connectivity;
 assert.deepEqual(edge.shared,['same']);assert.equal(edge.count,1);assert.equal(edge.overlap,1/3);
 assert.deepEqual(graph.narrow.semantic.map(e=>[e.a,e.b,e.count]),[['a','c',0]]);
 assert.equal(graph.middle.connectivity.length,1);
 assert.equal(graph.middle.connectivity[0].count,1);
});
const item=(id,angle,source=id)=>({id,source,vector:unit([Math.cos(angle),Math.sin(angle)])});
test('provisional hierarchy names use source titles instead of progress narration',()=>{
 const members=['MLflow experiment tracking','MLflow experiment artifacts'].map((sourceLabel,i)=>({
   ...item(String(i),0),sourceLabel,label:'I will check both repositories and push the changes'
 }));
 const levels=hierarchy([{id:'leaf',members}],{middle:.5,broad:.4});
 for(const nodes of Object.values(levels))assert.equal(nodes[0].label,'MLflow · experiment · tracking');
});
test('exact cross-source clusters reject outliers, duplicate sources, and chains',()=>{
 const data=[item('a',0),item('b',0.4),item('c',0.8),item('d',2,'same'),item('e',2.01,'same')];
 const topics=discover(data,0.9);
 assert.equal(topics.length,1);assert.equal(topics[0].length,2);
 assert.deepEqual(discover(data.reverse(),0.9),topics);
 assert.equal(unit([0,0]),null);assert.equal(unit([NaN]),null);
 assert.deepEqual(discover([item('a',0),item('b',0)].map(i=>({...i,evidence:[{excerpt:'identical boilerplate'}]}))),[]);
});
test('project and citation ownership are checked before embedding',()=>{
 const group={id:'knowledge:one',label:'x',metadata:{citations:[{chat:'one',excerpt:'Calibration changed'},{chat:'two',excerpt:'private'}]}};
 const snap={records:[group,{id:'chat:one',label:'A',metadata:{id:'one',project:'demo'}}],links:[{subject:'chat:one',predicate:'contains',object:group.id}]};
 assert.equal(groupItems(snap,'other').length,0);assert.equal(groupItems(snap,'demo')[0].evidence.length,1);
});

test('short UI copy bounds include Unicode, whitespace, and long single words',async()=>{
 const {copy}=await import('../src/search/topics.mjs');
 assert.equal(copy({name:' ',summary:'x'}),null);
 const result=copy({name:'one two three four five six seven',summary:'🌱'.repeat(300)});
 assert.equal(result.name,'one two three four five six');assert.equal(Array.from(result.summary).length,180);
 assert.ok(Array.from(copy({name:'x'.repeat(200),summary:'A topic.'}).name).length<=42);
});
test('label prompt takes representatives from different original sources',async()=>{
 const {representatives}=await import('../src/search/topics.mjs');
 const members=['A','A','B','C','D','E'].map(source=>({source,label:source,evidence:[{excerpt:'X'.repeat(1000)}]}));
 const samples=representatives(members);assert.deepEqual(samples.map(x=>x.label),['A','B','C','D']);
 assert.ok(samples.every(x=>x.excerpt.length<=220));
});
test('a label is specific to the saved ingest, active scope, model profile and exact evidence',async()=>{
 const {topicKey}=await import('../src/search/topics.mjs');
 const scope=['bank','started','account','project','revision'];
 const member={id:'a',label:'sample',source:'chat:1',evidence:[{turn:'t',start:2,end:4,excerpt:'ok'}]};
 const key=topicKey(scope,null,[member]);
 assert.notEqual(topicKey(['other',...scope.slice(1)],null,[member]),key);
 assert.notEqual(topicKey(scope,null,[{...member,evidence:[]}]),key);
 assert.notEqual(topicKey(scope,{routes:{local:{model:'new'}}},[member]),key);
});
test('curated topics survive reordering and dismissed members stay out of discovery',async()=>{
 const {applyEdits}=await import('../src/search/topic-edits.mjs');
 const data=['a','b','c','d'].map((id,i)=>({...item(id,i/100),stamp:id,evidence:[{excerpt:id}]}));
 const edits={byMember:new Map([['a',{bucket:'ab',name:'Named'}],['b',{bucket:'ab',name:'Named'}],['c',{bucket:null}]])};
 assert.deepEqual(applyEdits(data.reverse(),edits).map(g=>[g.custom,g.members.map(m=>m.id)]),[['Named',['a','b']]]);
 assert.deepEqual(applyEdits(data.filter(m=>m.id!=='a'),edits),[]);
});
import {originalChat,useful} from '../src/search/topic-clusters.mjs';
import {batchCopy,namingPolicy} from '../src/search/topics.mjs';
test('repository status never becomes the supporting knowledge',()=>{
 for(const line of ['merge into main','I’ll merge the current branch into main, then push main.', 'The merge was a clean fast-forward.', 'git status','ok'])assert.equal(useful(line),false);
 assert.equal(useful('Push notifications use webhooks.'),true);
 assert.equal(useful('Merge sort is stable.'),true);
 assert.equal(useful('We decided to merge the two indexes because reads were slow.'),true);
});
test('topic batch requires a complete bijection',()=>{
 const a={index:0,name:'Drift',summary:'Calibration drift.'},b={...a,index:1,name:'Offset'};
 assert.equal(batchCopy({topics:[b,a]},2)[0].name,'Drift');
 for(const topics of [[a],[a,a],[a,null],[b,{...a,index:3}]])assert.equal(batchCopy({topics},2),null);
});
test('provider links require a native conversation UUID and known export feed',()=>{
 const id='12345678-abcd-1234-abcd-123456789abc';
 assert.equal(originalChat({feed_kind:'claude-export',id}).url,'https://claude.ai/chat/'+id);
 assert.equal(originalChat({feed_kind:'chatgpt-export',id}).url,'https://chatgpt.com/c/'+id);
 assert.equal(originalChat({feed_kind:'codex-local',id}),undefined);
 assert.equal(originalChat({feed_kind:'claude-export',id:id+'?share=1'}),undefined);
});
test('bulk naming requires a separate finite budget and respects stricter limits',()=>{
 const config={tasks:{default:{dailyCloudUsd:3}},topicNaming:{openaiAccounts:['demo']}};
 for(const dailyCloudUsd of [undefined,0,'2',-1,Infinity]){
   config.topicNaming.dailyCloudUsd=dailyCloudUsd;
   assert.equal(namingPolicy(config).localOnly,true);
 }
 config.topicNaming.dailyCloudUsd=1;
 assert.equal(namingPolicy(config).config.tasks.default.dailyCloudUsd,1);
 assert.equal(namingPolicy(config,true).localOnly,true);
 config.topicNaming.dailyCloudUsd=10;
 assert.equal(namingPolicy(config).config.tasks.default.dailyCloudUsd,3);
});
