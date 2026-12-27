import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const outputs = { import_relevance:"evidence_json", chat_summary:"cited_summary", query_plan:"plan_json", answer_synthesis:"cited_answer", memory_reflect:"evidence_json" };
const credentials = { openrouter:"OPENROUTER_API_KEY", anthropic:"ANTHROPIC_API_KEY", openai:"OPENAI_API_KEY" };
const positive = n => Number.isSafeInteger(n) && n > 0;
const list = xs => Array.isArray(xs) && xs.length > 0 && xs.every(x => typeof x === "string" && x.length > 0) && new Set(xs).size === xs.length;
function check(condition, message) { if (!condition) throw Error(message); }

export function validate(config) {
  check(config.version === 1 && /^GPU-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(config.gpu), "Invalid version or GPU UUID");
  for (const [name,r] of Object.entries(config.routes)) {
    check(typeof r.model === "string" && r.model.trim() && positive(r.context) && list(r.outputs) && r.outputs.every(x=>Object.values(outputs).includes(x)), "Invalid model profile: "+name);
    if(r.provider === "local") check(!r.credential && !r.downstream && !/cloud/i.test(r.model), "Invalid local generation route");
    else check(Object.hasOwn(credentials,r.provider) && r.credential === credentials[r.provider], "Invalid provider or secret reference: "+name);
    if(r.provider === "openrouter") check(list(r.downstream) && r.downstream.every(x=>/^[a-z0-9-]+$/.test(x)), "Explicit downstream destinations required");
  }
  check(Object.keys(config.tasks).length === Object.keys(outputs).length, "Unexpected task count");
  for (const [name,output] of Object.entries(outputs)) {
    const t=config.tasks[name];
    check(t?.output === output && list(t.routes) && config.routes[t.routes[0]]?.provider === "local", "Invalid task routes: "+name);
    check([t.maxInputTokens,t.maxOutputTokens,t.timeoutSeconds,t.maxAttempts,t.concurrency].every(positive) && t.maxAttempts <= t.routes.length && Number.isFinite(t.dailyCloudUsd) && t.dailyCloudUsd >= 0, "Invalid limits: "+name);
    for(const key of t.routes) {
      const r=Object.hasOwn(config.routes,key) && config.routes[key];
      check(r && r.outputs.includes(output) && r.context >= t.maxInputTokens+t.maxOutputTokens, "Incompatible route: "+key);
    }
  }
  return config;
}

// Preview only. Phase 2 must reserve budget and Phase 3 must acquire a GPU lease at dispatch.
export function preview(config,task,state={}) {
  validate(config);
  check(Object.hasOwn(outputs,task),"Unknown task");
  const profile=config.tasks[task];
  return profile.routes.map(name=>{
    const r=config.routes[name];
    let reason=null;
    if(r.provider==="local"){
      const a=state.allocation;
      if(a?.enabled!==true || a.gpu!==config.gpu || a.model!==r.model || a.admitted!==true || !Number.isSafeInteger(a.expiresAt) || a.expiresAt<=Date.now()) reason="local unavailable";
    } else {
      const destinations=[r.provider,...(r.downstream??[])];
      if(!Array.isArray(state.policies) || !state.policies.length || !state.policies.every(p=>Array.isArray(p) && destinations.every(d=>p.includes(d)))) reason="destination restricted";
      else if(!Array.isArray(state.credentials) || !state.credentials.includes(r.credential)) reason="credential unavailable";
      else if(!(profile.dailyCloudUsd>0 && Number.isFinite(state.remainingUsd) && state.remainingUsd>0)) reason="budget unavailable";
    }
    return {name,model:r.model,eligible:reason===null,reason};
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const config=validate(JSON.parse(readFileSync(process.argv[2] || "deploy/cortex.yaml","utf8")));
  for(const task of Object.keys(outputs)) console.log(task,preview(config,task).map(r=>r.name+" ("+(r.reason??"eligible")+")").join(" -> "));
}
