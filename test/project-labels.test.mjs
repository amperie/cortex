import test from 'node:test'
import assert from 'node:assert/strict'
import {projectLabels} from '../src/web/workspace/project-labels.js'

test('authored names take priority and unrelated accounts cannot rename projects',()=>{
 const project='/projects/HTTPServer'
 const chats=[{project,account:'other',effective:'include',project_name:'Private'}]
 assert.equal(projectLabels([project],{chats},'demo').get(project),'HTTP Server')
 const filedProjects=[{project,account:'demo',projectName:'API gateway'}]
 assert.equal(projectLabels([project],{chats,filedProjects},'demo').get(project),'API gateway')
})

test('ambiguous visualization titles fall back to the date and type',()=>{
 const project='/home/test/.codex/visualizations/2026/09/02/0123456789abcdef1234'
 const chats=['First','Second'].map(title=>({project,title,account:'demo',effective:'include'}))
 assert.equal(projectLabels([project],{chats},'demo').get(project),'Codex visualization · 2026-09-02')
})

test('same leaf names keep their own parent and identity',()=>{
 const ids=['/research/models','/production/models']
 assert.deepEqual([...projectLabels(ids,{chats:[]},'demo').values()],['Models · Research','Models · Production'])
})
