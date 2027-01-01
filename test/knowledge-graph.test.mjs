import test from 'node:test'
import assert from 'node:assert/strict'
import {graphData} from '../src/search/knowledge-graph.mjs'
import {graphLevel,position} from '../src/web/workspace/graph-layout.js'

const passage=(id,text,vector=null)=>({passage:id,record:id,kind:'chat',excerpt:text,vector:JSON.stringify(vector),project:'A',total:3,matches:1,hit:id==='2'})
test('similarity edges and matching nodes retain their evidence through aggregation',()=>{
 const data=graphData([passage('1','training',[1,0]),passage('2','transfer',[.9,.1]),passage('3','unrelated',[0,1])])
 assert.equal(data.links.length,1)
 assert.equal(data.links[0].reason,'Similar meaning')
 assert.equal(data.nodes[0].passage,'2')
 assert.ok(data.nodes.every(n=>!('vector' in n)))
 const {nodes}=graphLevel(data,'Topics')
 assert.equal(nodes.length,2)
 assert.equal(nodes.find(n=>n.hit).members.length,2)
})
test('source and lexical edges remain distinct without an encoder',()=>{
 const a=passage('1','skill transfer protocol'),b=passage('2','skill transfer experiment')
 const c={...passage('3','unrelated'),record:'2'}
 const data=graphData([a,b,c])
 assert.deepEqual(data.links.map(e=>e.reason).sort(),['Same source','Shared words · skill, transfer'])
 assert.equal(graphLevel(data,'Evidence').nodes.length,3)
 assert.equal(graphLevel(data,'Overview').nodes.length,1)
})
test('search highlighting preserves positions for the same set of nodes',()=>{
 const rows=Array.from({length:120},(_,i)=>passage(String(i),'test text '+i))
 function layout(items){
  const {nodes,links}=graphLevel(graphData(items),'Evidence')
  position(nodes,links)
  assert.ok(nodes.every(n=>Number.isFinite(n.x+n.y)))
  return nodes.map(n=>[n.id,n.x,n.y]).sort()
 }
 assert.deepEqual(layout(rows),layout(rows.reverse().map(n=>({...n,hit:false}))))
})
