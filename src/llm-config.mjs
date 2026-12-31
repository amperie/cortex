import { readConfig,catalog } from "./config.mjs";
import { pathToFileURL } from "node:url";

const outputs = { import_relevance:"evidence_json", chat_summary:"cited_summary", query_plan:"plan_json", answer_synthesis:"cited_answer", search_assessment:"cited_answer", memory_reflect:"evidence_json" };
const credentials = { openrouter:"OPENROUTER_API_KEY", anthropic:"ANTHROPIC_API_KEY", openai:"OPENAI_API_KEY" };
const positive = n => Number.isSafeInteger(n) && n > 0;
// One in flight and enough waiters to form a full local batch. Keep pool
// connections available for lease checks and transactional evidence commits.
export function ingestWindow(config,pool){
  const rt=config.localRuntime;
  const cap=rt?.engine==="ollama"?1:(rt?.maxBatchRequests??1);
  const lanes=(rt?.gpuMode??"replicated")==="replicated"?(rt?.gpus?.length??1):1;
  const width=lanes*(cap+(cap>1?1:0));
  return Math.max(1,Math.min(width,Math.floor((pool.options?.max??10)/2)));
}
const list = xs => Array.isArray(xs) && xs.length > 0 && xs.every(x => typeof x === "string" && x.length > 0) && new Set(xs).size === xs.length;
function check(condition, message) { if (!condition) throw Error(message); }

export function validate(config) {
  check(config.version === 1 && /^GPU-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(config.gpu), "Invalid version or GPU UUID");
  if(config.localRuntime!==undefined){
    const rt=config.localRuntime;
    check(rt && ["ollama","transformers"].includes(rt.engine),"Invalid local runtime engine");
    const local=Object.values(config.routes).find(r=>r.provider==="local");
    const repo=rt.repository??local?.model;
    check(typeof repo==="string" && /^[\w.-]+\/[\w.-]+$/.test(repo) && !repo.split("/").some(s=>s==="."||s===".."),"Expected Hugging Face repository ID");
    check(["sharded","replicated"].includes(rt.gpuMode??"replicated"),"Invalid GPU mode");
    const devices=rt.gpus??[config.gpu];
    check(list(devices) && devices[0]===config.gpu && devices.every(g=>/^GPU-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(g)),"Invalid local GPU placement");
    check(rt.quantization===undefined || (typeof rt.quantization==="string" && (rt.engine==="transformers"?["auto","fp16","int8","int4"].includes(rt.quantization):/^[A-Za-z0-9_]+$/.test(rt.quantization))),"Invalid local quantization");
    check([rt.queueSize??32,rt.queueSeconds??12,rt.loadTimeoutSeconds??600].every(positive),"Invalid local runtime limits");
    check(positive(rt.maxBatchRequests??1) && (rt.maxBatchRequests??1)<=32 && positive(rt.vramReserveMiB??512),"Invalid batch or VRAM limit");
  }
  for (const [name,r] of Object.entries(config.routes)) {
    check(typeof r.model === "string" && r.model.trim() && positive(r.context) && list(r.outputs) && r.outputs.every(x=>Object.values(outputs).includes(x)), "Invalid model profile: "+name);
    if(r.provider === "local") check(!r.credential && !r.downstream && !/cloud/i.test(r.model), "Invalid local generation route");
    else check(Object.hasOwn(credentials,r.provider) && r.credential === credentials[r.provider], "Invalid provider or secret reference: "+name);
    if(r.reasoningEffort!=null)check(['local','openai'].includes(r.provider)&&['low','medium','high'].includes(r.reasoningEffort),'Invalid reasoning effort');
    if(r.provider === "openrouter") check(list(r.downstream) && r.downstream.every(x=>/^[a-z0-9-]+$/.test(x)), "Explicit downstream destinations required");
  }
  const expected={...outputs,...(config.tasks.guidance&&{guidance:'cited_answer'}),...(config.tasks.default&&{default:'cited_summary'})};
  check(Object.keys(config.tasks).length === Object.keys(expected).length, "Unexpected task count");
  for (const [name,output] of Object.entries(expected)) {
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

// Eligibility preview. The dispatcher separately reserves quota and checks live admission.
export function preview(config,task,state={},routes=config.tasks[task]?.routes) {
  validate(config);
  check(Object.hasOwn(config.tasks,task),"Unknown task");
  const profile=config.tasks[task];
  return routes.map(name=>{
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
  const config=validate(catalog(readConfig(process.argv[2])));
  for(const task of Object.keys(config.tasks)) console.log(task,preview(config,task).map(r=>r.name+" ("+(r.reason??"eligible")+")").join(" -> "));
}
