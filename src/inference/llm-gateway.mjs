import {createHash} from 'node:crypto';
import {log} from '../logging.mjs';
import {preview, validate, ingestWindow} from '../llm-config.mjs';
import {withJob} from './llm-ledger.mjs';
import {taskRoutes} from './task-routing.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const cloud = {
  openai:'https://api.openai.com/v1/chat/completions',
  openrouter:'https://openrouter.ai/api/v1/chat/completions',
  anthropic:'https://api.anthropic.com/v1/messages'
};
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// All options and callbacks are supplied by trusted server code, never by a public request.
export function createGateway({pool, config, environment=process.env, localEndpoint, readState,
  fetchImpl=fetch, cloudCostBounds={}, attemptTimeoutMs=15000}) {
  validate(config);
  if (localEndpoint) {
    const url=new URL(localEndpoint);
    if (!['127.0.0.1','[::1]'].includes(url.hostname) || !['http:','https:'].includes(url.protocol) || url.username || url.password)
      throw Error('Dedicated loopback runtime required');
  }
  if (!Number.isSafeInteger(attemptTimeoutMs) || attemptTimeoutMs < 1) throw Error('Invalid attempt deadline');
  const revision = digest(config);
  const cooling = new Map();
  return async function dispatch({workspace,id,task='default',prompt,sourceVersion,accept,commit,responseSchema,provider,selectionRoute}) {
    if (!Object.hasOwn(config.tasks,task) || ![workspace,id,prompt,sourceVersion].every(x=>typeof x==='string' && x.length)
        || typeof accept!=='function' || typeof commit!=='function') throw Error('Incomplete inference job');
    const profile=config.tasks[task];
    // A conservative UTF-8 bound also leaves room for the provider message wrapper.
    const job={workspace,id,task,sourceVersion,inputKey:digest([task,sourceVersion,prompt])};
    const deadline=Date.now()+profile.timeoutSeconds*1000;
    const classifier=task==='import_relevance';
    const dispatchOnce=()=>withJob(pool,job,profile,async ledger=>{
      if (Buffer.byteLength(prompt)+64 > profile.maxInputTokens) return ledger.defer('input budget exceeded');
      const override=await ledger.override();
      const routes=override?.routes ?? profile.routes;
      if (!routes.length || new Set(routes).size!==routes.length || routes.some(r=>!profile.routes.includes(r))
          || routes.some((r,i)=>i>0 && config.routes[r].provider==='local')) throw Error('Invalid task override');
      let attempts=0, reason='no eligible route', localUnavailable=false;
      const selected=selectionRoute && task==='answer_synthesis' && override?.settings?.remote_enabled!==false
        ? [selectionRoute] : taskRoutes(config,task,override?.settings,override?.routes);
      if(selectionRoute && !selected.includes(selectionRoute))return ledger.defer('selection route disabled');
      if(!selected.length)return ledger.defer('task routing disabled or restricted');
      const queue=selected.filter(name=>!provider||config.routes[name].provider===provider);let repair=false;
      if(!queue.length)return ledger.defer('requested provider unavailable');
      for (const [index,name] of queue.entries()) {
        if (attempts>=profile.maxAttempts+Number(repair) || Date.now()>=deadline) break;
        const route=config.routes[name], local=route.provider==='local';
        const state=await readState(job);
        const lease=state.allocation?.lease;
        if (state.authorized!==true) return ledger.defer('source unavailable');
        const candidate=preview(config,task,{...state,remainingUsd:state.workspaceDailyUsd,
          credentials:Object.values(config.routes).map(r=>r.credential).filter(k=>k && environment[k])},selected).find(r=>r.name===name);
        if (!candidate.eligible) {
          reason=candidate.reason;
          if(local && reason==='local unavailable')localUnavailable=true;
          continue;
        }
        if(!local && !await ledger.remoteEnabled()){reason='remote inference disabled';continue;}
        if(!local && !await ledger.admitRemote())return ledger.defer('task busy');
        const endpoint=local ? localEndpoint : cloud[route.provider];
        if (!endpoint) { reason='runtime unavailable'; continue; }
        const circuitKey=route.provider+'/'+route.model;
        if (cooling.get(circuitKey)>Date.now()) {
          if(classifier && local)return ledger.defer('local inference busy');
          reason='provider cooling down'; continue;
        }
        const cost=local ? 0 : (override?.settings?.fallback===name || task==='default') ? route.adminReservationUsd : cloudCostBounds[name];
        if (!local && !(Number.isFinite(cost) && cost>0)) { reason='missing cost bound'; continue; }
        if (!await ledger.start(name,route.model,revision+':'+(override?.revision??0),cost,state.workspaceDailyUsd)) {
          reason='budget unavailable'; continue;
        }
        attempts++;
        log.debug('gateway.attempt',{task,provider:route.provider,attempt:attempts});
        if ((await ledger.override())?.revision!==override?.revision) {
          await ledger.finish('interrupted','configuration changed',null);
          return ledger.defer('configuration changed');
        }
        const latest=await readState(job);
        const stillAllowed=latest.authorized===true && preview(config,task,{...latest,
          remainingUsd:latest.workspaceDailyUsd,credentials:[route.credential]},selected).find(r=>r.name===name).eligible;
        let value, usage;
        try {
          if (!stillAllowed || (!local && !await ledger.remoteEnabled()) || (local && (!lease || lease!==latest.allocation.lease))) throw Error('admission changed');
          // The runtime validates the live lease on admission and drains admitted work on Off.
          const remaining=Math.min(deadline-Date.now(),attemptTimeoutMs);
          if (remaining<=0) throw Error('deadline exceeded');
          const anthropic=route.provider==='anthropic';
          const headers={'content-type':'application/json'};
          const body={model:route.model,messages:[{role:'user',content:repair&&local?'The previous response failed schema validation. Follow the requested JSON format exactly.\n'+prompt:prompt}],max_tokens:profile.maxOutputTokens,stream:false};
          const reasoningOpenAI=route.provider==='openai'&&(route.model==='chat-latest'||/^gpt-[56](?:[.-]|$)/.test(route.model));
          if((local||reasoningOpenAI)&&route.reasoningEffort)body.reasoning_effort=route.reasoningEffort;
          if(reasoningOpenAI){
            body.max_completion_tokens=body.max_tokens;delete body.max_tokens;
          }
          if(responseSchema && (local || route.provider==='openai')){
            body.response_format={type:'json_schema',json_schema:{name:task,strict:true,schema:responseSchema}};
            if(!reasoningOpenAI)body.temperature=0;
          }
          const nativeAnthropicSchema=anthropic && responseSchema && /^claude-opus-5(?:-|$)/.test(route.model);
          if(nativeAnthropicSchema){
            body.output_config={format:{type:'json_schema',schema:responseSchema}};
          }else if(anthropic && responseSchema){
            body.tools=[{name:task,description:'Return the requested structured answer.',input_schema:responseSchema}];
            body.tool_choice={type:'tool',name:task};
          }
          if (local) {
            // The dedicated runtime must validate this lease without loading a model.
            if (!latest.allocation.lease) throw Error('admission changed');
            headers['x-cortex-lease']=latest.allocation.lease;
            headers['x-cortex-task']=task;
            headers['x-cortex-deadline-ms']=String(Date.now()+remaining);
          } else if (anthropic) {
            headers['anthropic-version']='2023-06-01'; headers['x-api-key']=environment[route.credential];
          } else headers.authorization='Bearer '+environment[route.credential];
          if (route.provider==='openrouter') body.provider={only:route.downstream,allow_fallbacks:false};
          const res=await fetchImpl(endpoint,{method:'POST',headers,body:JSON.stringify(body),
            redirect:'error',signal:AbortSignal.timeout(remaining)});
          if (!res.ok) {
            if (res.status===429 || res.status>=500) {
              const h=res.headers.get('retry-after');
              const until=h && /^\d+$/.test(h) ? Date.now()+Number(h)*1000 : Date.parse(h);
              cooling.set(circuitKey,Math.max(Date.now()+1000,until || Date.now()+(local && res.status===503?1000:30000)));
            }
            await res.body?.cancel();
            throw Error('provider HTTP '+res.status);
          }
          let data;
          try{data=await res.json();}catch{throw Error("invalid output");}
          const content=anthropic ? data?.content?.filter(x=>x.type==='text').map(x=>x.text).join('') : data?.choices?.[0]?.message?.content;
          // Some instruction models wrap an otherwise exact JSON document in one Markdown fence.
          const fenced=typeof content==='string' && /^\s*```json\s*\n([\s\S]*?)\n```\s*$/i.exec(content);
          if(anthropic && data.stop_reason==='max_tokens')throw Error('output truncated');
          if(anthropic && responseSchema && !nativeAnthropicSchema){
            const result=data.content?.find(x=>x.type==='tool_use'&&x.name===task);
            if(!result)throw Error('missing structured response');
            value=result.input;
          }else{
            try{value=JSON.parse(fenced ? fenced[1] : content);}catch{throw Error('invalid output');}
          }
          if (!await accept(value)) throw Error(anthropic && responseSchema?'response validation failed':'invalid output');
          usage=Object.fromEntries(Object.entries(data.usage??{}).filter(([k,v])=>['input_tokens','output_tokens','prompt_tokens','completion_tokens','total_tokens'].includes(k) && Number.isSafeInteger(v) && v>=0));
        } catch (error) {
          reason=/^(provider HTTP \d{3}|invalid output|output truncated|missing structured response|response validation failed|admission changed|deadline exceeded)$/.test(error.message) ? error.message : 'provider or output failure';
          if(local && !repair && reason==='invalid output'){repair=true;queue.splice(index+1,0,name);}
          await ledger.finish('failed',reason,null);
          log.warn('gateway.attempt_failed',{task,provider:route.provider,attempt:attempts,reason});
          if(classifier && local && reason==='provider HTTP 503')return ledger.defer('local inference busy');
          continue;
        }
        if ((await readState(job)).authorized!==true) {
          await ledger.finish('interrupted','source unavailable',usage);
          return ledger.defer('source unavailable');
        }
        // The consumer rechecks source versions/selection in this same transaction.
        await ledger.finish('completed',null,usage,db=>commit(db,value));
        log.info('gateway.completed',{task,provider:route.provider,attempts});
        return {status:'completed',route:name,value};
      }
      const deferred=await ledger.defer(classifier && localUnavailable && !attempts?'local unavailable':reason);
      log.warn('gateway.deferred',{task,attempts});
      return {...deferred,attempts};
    },classifier?ingestWindow(config,pool):1);
    for(let delay=1000;;delay=Math.min(delay*2,5000)){
      const result=await dispatchOnce();
      if(!classifier || !['local inference busy','local unavailable','task busy','job busy'].includes(result.reason))return result;
      // Release all job/slot locks before waiting. The worker can resume this ID after the deadline.
      if(Date.now()+delay>=deadline)return {...result,retryable:true};
      await wait(delay);
    }
  };
}
