import test from "node:test";
import assert from "node:assert/strict";
import {skipReason,digest} from "../src/ingestion/research.mjs";
test("only clear operational turns are excluded; failed science and mixed evidence survive",()=>{
 assert.equal(skipReason("Fix the merge conflict and rerun git status."),"Git troubleshooting");
 assert.equal(skipReason("Debug the broken React dialog."),"UI troubleshooting");
 assert.equal(skipReason("A UI bug changed the evaluation split; the reported accuracy is invalid."),null);
 assert.equal(skipReason("This observation is ambiguous."),null);
});
test("summary uses cited excerpts and leaves operational noise out",()=>{
 const result=digest([{turn:"a",role:"user",body:"Fix the merge conflict."},{turn:"b",role:"assistant",body:"We observed 27% accuracy on the disjoint evaluation split."}]);
 assert.equal(result.length,1);assert.equal(result[0].turn,"b");assert.equal(result[0].group,"Findings");
});
