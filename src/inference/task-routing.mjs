const descriptions={
  default:'Default LLM chain',
  import_relevance:'Import relevance and retention decisions',
  chat_summary:'Summaries and grouping related records',
  query_plan:'Intent and query planning',
  answer_synthesis:'Evidence-based answers',
  search_assessment:'Search result assessments',
  guidance:'Project guidance and experiment recommendations',
  memory_reflect:'Memory reflection and maintenance'
};
export function modelChoices(config,task){
  const p=config.tasks[task];
  return Object.entries(config.routes).filter(([,r])=>
    ['anthropic','openai'].includes(r.provider)&&r.adminReservationUsd>0&&r.outputs.includes(p.output)&&r.context>=p.maxInputTokens+p.maxOutputTokens
  ).map(([id,{provider,model}])=>({id,provider,model}));
}
export function taskRoutes(config,task,saved,scope){
  const defaults=config.tasks[task].routes;
  if(!saved)return scope??defaults;
  const routes=scope??defaults;
  const local=saved.local_enabled?routes.filter(id=>config.routes[id]?.provider==='local'):[];
  if(!saved.remote_enabled||config.tasks[task].dailyCloudUsd<=0)return local;
  if(!saved.fallback)return [...local,...routes.filter(id=>config.routes[id]?.provider!=='local')];
  const allowed=modelChoices(config,task).some(r=>r.id===saved.fallback)&&(!scope||scope.includes(saved.fallback));
  return allowed?[...local,saved.fallback]:local;
}
export async function routingList(pool,config,investigation){
  const saved=(await pool.query('SELECT * FROM llm_task_routing')).rows;
  const uses=new Map(Object.keys(config.tasks).map(t=>[t,[]]));
  uses.get('default')?.push('topic naming at every level');
  if(investigation){
    for(const [stage,s] of Object.entries(investigation.stages??{}))uses.get(s.task)?.push(stage);
    for(const [label,s] of [['automatic intent routing',investigation.autoRoute],['answer review',investigation.answerReview]])
      if(s)uses.get(s.task)?.push(label+(s.enabled?'':' (off)'));
  }
  return Object.entries(config.tasks).map(([task,p])=>{
    const s=saved.find(row=>row.task===task);
    const defaults=p.routes.filter(id=>config.routes[id].provider!=='local');
    return {task,label:descriptions[task]??task,uses:uses.get(task),choices:modelChoices(config,task),
      localModel:config.routes[p.routes[0]].model,local:s?.local_enabled??true,remote:s?.remote_enabled??(defaults.length>0&&p.dailyCloudUsd>0),
      remoteAllowed:p.dailyCloudUsd>0,defaults:defaults.map(id=>config.routes[id].model),fallback:s?.fallback??'',revision:s?.revision??0};
  });
}
export async function saveTaskRouting(pool,config,b){
  const invalid=(code,message)=>Object.assign(Error(message),{code});
  if(!b||!Object.hasOwn(config.tasks,b.task)||typeof b.local!=='boolean'||typeof b.remote!=='boolean'||
    !Number.isSafeInteger(b.revision)||b.revision<0||typeof b.fallback!=='string')throw invalid(400,'Invalid task routing settings');
  if(b.fallback&&!modelChoices(config,b.task).some(r=>r.id===b.fallback))throw invalid(400,'Unknown fallback model');
  if(b.remote&&(!config.tasks[b.task].dailyCloudUsd||(!b.fallback&&!config.tasks[b.task].routes.some(r=>config.routes[r].provider!=='local'))))
    throw invalid(400,'No eligible remote route');
  const args=[b.task,b.local,b.remote,b.fallback||null];
  const result=b.revision===0
    ? await pool.query('INSERT INTO llm_task_routing VALUES($1,$2,$3,$4,1) ON CONFLICT DO NOTHING RETURNING revision',args)
    : await pool.query('UPDATE llm_task_routing SET local_enabled=$2,remote_enabled=$3,fallback=$4,revision=revision+1 WHERE task=$1 AND revision=$5 RETURNING revision',[...args,b.revision]);
  if(!result.rowCount)throw invalid(409,'Settings changed. Reload to see the current selection.');
  return result.rows[0];
}
