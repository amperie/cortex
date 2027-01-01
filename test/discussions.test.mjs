import test from 'node:test'
import assert from 'node:assert/strict'
import {partition} from '../src/search/discussions.mjs'

const turn=(question,more={})=>({project:'Atlas',question,reply:'',ids:['a'],...more})
const topic=turn('Transfer memory across model architectures?',{time:1})
const follow=turn('Why?')
const sizes=xs=>partition(xs).map(part=>part.length)

test('adjacent exchanges expand around a topic and stop at topic switches',()=>{
 assert.deepEqual(sizes([topic,turn('Will memory transfer work?'),follow,turn('New topic: memory transfer deadline?')]),[3,1])
 assert.deepEqual(sizes([topic,turn('Plan the holiday')]),[1,1])
 assert.deepEqual(sizes([topic,...Array(7).fill(follow)]),[5,3])
})

test('never bridge a branch, hidden exchange, long gap or different project',()=>{
 for(const extra of [{project:'Beacon'},{parent:'other'},{time:7*3600000}])
  assert.deepEqual(sizes([topic,{...follow,...extra}]),[1,1])
 assert.deepEqual(sizes([topic,{...follow,blocked:true},follow]),[1,1])
})
