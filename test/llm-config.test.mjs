import {catalog,readConfig,defaultConfig} from '../src/config.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import {preview,validate} from "../src/llm-config.mjs";

const fresh=()=>catalog(readConfig(defaultConfig));
test("local runtime validates repository, GPU placement and queue limits",()=>{
  const c=fresh();
  c.localRuntime={engine:"ollama",repository:"example/Phi-GGUF",quantization:"Q4_K_M",gpus:[c.gpu],queueSize:8};
  validate(c);
  for(const invalid of [{repository:"/weights"},{gpus:[c.gpu,c.gpu]},{queueSize:0},{maxBatchRequests:33},{vramReserveMiB:-1},{engine:"transformers",quantization:"Q4_K_M"}]){
    assert.throws(()=>validate({...c,localRuntime:{...c.localRuntime,...invalid}}));
  }
});
test("resolve all task profiles and reject bad aliases, limits, credentials and capabilities",()=>{
  const c=validate(fresh());
  for(const task of Object.keys(c.tasks)) assert.deepEqual(preview(c,task).map(x=>x.name),c.tasks[task].routes);
  for(const change of [c=>c.tasks.query_plan.routes.push("unknown"),c=>c.routes.router.downstream=[],c=>c.routes.local.context=512,c=>c.routes.claude.credential="OTHER",c=>c.routes.local.outputs=["plan_json"],c=>c.tasks.chat_summary.concurrency=0]){
    const bad=fresh();change(bad);assert.throws(()=>validate(bad));
  }
});
test("intersect all permissions, fence expired allocations, respect task-specific fallbacks",()=>{
  const c=fresh(),state={credentials:["OPENROUTER_API_KEY","ANTHROPIC_API_KEY","OPENAI_API_KEY"],policies:[["openrouter","openai","anthropic"]],remainingUsd:1};
  const names=(task)=>preview(c,task,state).filter(x=>x.eligible).map(x=>x.name);
  assert.deepEqual(names("import_relevance"),["router","claude"]);
  assert.deepEqual(names("query_plan"),["openai","claude"]);
  state.policies.push(["openrouter","anthropic"]);assert.deepEqual(names("import_relevance"),["claude"]);
  state.policies.push([]);assert.deepEqual(names("query_plan"),[]);
  state.allocation={enabled:true,gpu:c.gpu,model:c.routes.local.model,admitted:true,expiresAt:Date.now()+60000};
  assert.deepEqual(names("memory_reflect"),["local"]);
  state.allocation.expiresAt=0;assert.deepEqual(names("memory_reflect"),[]);
  state.policies=[];assert.deepEqual(names("import_relevance"),[]);
});
