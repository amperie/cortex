import test from 'node:test';
import assert from 'node:assert/strict';
import {extractArtifact} from '../src/ingestion/artifact-knowledge.mjs';
import {fileRefs} from '../src/ingestion/attachments.mjs';

test('report extraction preserves lines and omits operational chatter',()=>{
  const points=extractArtifact(Buffer.from('# Methods\nWe used a disjoint split.\nGit rebase conflict.\nCan you measure it again?'),'markdown');
  assert.deepEqual(points,[{group:'Methods',line:2,text:'We used a disjoint split.'}]);
});

test('compact metadata excludes debug fields and locates nested metrics',()=>{
  const points=extractArtifact(Buffer.from('{"metrics":{"x/y":0.8},"debug":"accuracy was 0"}'),'metadata');
  assert.deepEqual(points,[{group:'Metadata',locator:'/metrics/x~1y',text:'0.8'}]);
});

test('relative report references stay within enrolled directories',()=>{
  assert.deepEqual(fileRefs({},'[file](reports/result.md) [outside](../outside.md)').map(r=>r.path),['reports/result.md']);
});
