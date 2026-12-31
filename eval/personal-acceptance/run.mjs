import {appendFileSync,existsSync,readFileSync} from 'node:fs';
import {methods,requestBody} from '../../src/web/query-methods.mjs';

const [base,database,file]=process.argv.slice(2);
if(!base||!database||!file||existsSync(file))throw Error('Supply Cortex origin, saved database, and a new private JSONL output path');
const cards=[
 ['Visualize LLM activations','Mongo snapshot PCA','Where did I ask to plot principal components from a saved model snapshot?','Which storage backend and dimensionality reduction technique did I request?'],
 ['Set up remote Ray server','remote Ray server','Find my request to launch distributed jobs from an adapter.','Who was supposed to submit the jobs?'],
 ['Design brainstorming agent','brainstorming agent','Find the discussion about pausing an idea debate for my input.','When did I want a summary?'],
 ['Design nature-inspired brainstorm','ant colonies','Where did I look for organizational ideas in collective animal behavior?','What example from nature did I mention?'],
 ['Update algorithm base reconfigure','walk-forward live and backtest','Find the contract changes for generated trading algorithms.','Which modes did generated algorithms need to support?'],
 ['Enable scan cache in config','scan cache','Where was I trying to avoid repeating scans during experiments?','Was the cache already enabled when I asked?'],
 ['Create exp_2 notebook skeleton','exp_2 notebook','Which thread lays out the second experiment notebook?','Which notebook did I name?'],
 ['Build parallel Python test harness','parallel Python test harness','Find my plan to keep GPUs busy while benchmarking fine-tuned models.','What artifacts did I want to keep?'],
 ['Test weighted algorithm signals','weighted signal strength','Where did I consider tuning the relative influence of two trading strategies?','Was weighting proposed or reported as a tested improvement?'],
 ['Evaluate voting ensemble','voting scheme','Find my question about combining three strategies by consensus.','How many algorithms was I considering?'],
 ['Analyze MLflow experiment runs','annualized return','Where did I look for patterns between portfolio settings and annual performance?','What performance measure did I ask about?'],
 ['Compare MLflow train vs val runs','training and validation','Find the request to pair fitting runs with their holdout counterparts.','Did I want aggregate or one-to-one comparisons?'],
 ['Investigate missing Alpaca order','secondary_paper3','Find the paper trading command whose order never appeared at the broker.','Which account was on the command line?'],
 ['Document pipeline command options','pipeline command','Where did I ask for a command-line reference for the trading pipeline?','Which entry point did I ask about?'],
 ['Summarize frozen notebooks','frozen_','Find the request to inventory the locked-down Colab notebooks.','What prefix determined which files to include?']
];
const headers={...(database==='live'?{}:{'x-cortex-database':database}),origin:base,'content-type':'application/json'};
async function get(path,body){
 const r=await fetch(base+'/api/'+path,{headers,method:body?'POST':'GET',body:body&&JSON.stringify(body),signal:AbortSignal.timeout(90000)});
 if(!r.ok)throw Error(r.status+' '+(await r.text()).slice(0,200));
 return r.headers.get('content-type')?.includes('json')?r.json():{bytes:(await r.arrayBuffer()).byteLength};
}
const catalog=await get('catalog');
if(database==='live'){
 const scopes=new Map([...catalog.projects,...(catalog.documentScopes||[]),...catalog.chats].map(({account,project})=>[JSON.stringify([account,project]),{account,project}]));
 catalog.projects=[...scopes.values()];
}
async function run(card,id,values={}){
 const method=methods.find(m=>m.id===id), body=requestBody(method,card.account,card.project,values), start=Date.now();
 if(id==='ask'&&values.assess===true)body.assess=true;
 let data,error;
 try{data=await get(method.path,body)}catch(e){error=e.message}
 appendFileSync(file,JSON.stringify({database,title:card.title,expected:card.id,id,body,ms:Date.now()-start,data,error})+'\n');
 return data||{};
}
if(process.argv[5]==='live-projects'){
 const prompts=[
  ['Assess agent swarm progress','What had we actually finished on the multi-agent project?'],
  ['Detector support values and calculator design','Where did we discuss how a detector calculates the support it needs?'],
  ['Automate daily chat extraction','Find the conversation about automatically collecting my chat history every day.'],
  ['Sync chats and projects','Where did I ask to keep conversations and their projects in sync?'],
  ['Analyze GPT market run performance','Find the review of market performance for the GPT run.'],
  ['Attach multiple project folders','How did I want to work with several project directories at once?'],
  ['Map backend components','Find the discussion mapping the services behind Franki.'],
  ['Inventory workload-dev Terraform','Where did we inventory the development workload infrastructure?'],
  ['Choose IDE for Terraform IaC','Which conversation considered editors for infrastructure code?'],
  ['Map iOS API call journeys','Find the investigation tracing mobile app journeys through backend calls.'],
  ['Plan AWS Grafana OTel logs','Where did we plan how to view telemetry logs in Grafana?'],
  ['Analyze QA dashboard utilization','Find the review of whether the QA dashboard was being used.'],
  ['Review Rewards QA automation','Where did we review automated tests for rewards?'],
  ['Plan chat import from Codex and Claude','Find the plan to bring both assistants’ conversations into memory.'],
  ['Assess v1 SDK interface usability','Where did we review how easy the first SDK interface was to use?'],
  ['Add proprietary license text','Find the request to put licensing language in the wrapper.'],
  ['Check Ollama GPU compatibility','Which conversation checked if the GPU could run the local model server?'],
  ['Design Usage Metering Options','Where did we consider ways to measure customer usage?'],
  ['Design Quant Crucible UI','Find my request to design the Quant Crucible interface.'],
  ['Find Windows VM deploy steps','Where did we discuss installing the TV automation on a Windows virtual machine?'],
  ['Recommend observability stack','Find the backend discussion comparing monitoring tools.'],
  ['Create rollout roadmap','Where did we plan the rollout for the anomaly detection platform?']
 ];
 for(const [title,query] of prompts){
  const c=catalog.chats.find(c=>c.title===title&&c.message_count);
  if(!c)throw Error('Missing live chat '+title);
  await run(c,'conversation',{id:c.id});
  for(const id of ['full-text','passages','vectors','recall-passages'])await run(c,id,{query,project_filter:c.project});
 }
 process.exit(0);
}
if(process.argv[5]==='live-check'){
 const results=[];
 for(const [title,terms,query,question] of cards){
  const c=catalog.chats.find(c=>c.title===title&&c.message_count>0);
  if(!c)continue;
  const source=await run(c,'conversation',{id:c.id});
  for(const id of ['full-text','passages','vectors','recall-passages']){
   const r=await run(c,id,{query,project_filter:c.project});
   results.push([id,title,(r.hits||[]).findIndex(h=>h.record===c.id)+1]);
  }
  if(results.length===4){
   await run(c,'investigate',{task:question,project_filter:c.project,internal_only:true});
   const hits=await run(c,'full-text',{query:terms,project_filter:c.project});
   const ids=hits.hits?.slice(0,5).map(h=>h.passage);
   if(ids?.length){
    const selection=(await run(c,'select',{passages:ids.join('\n')})).selection;
    if(selection){
     await run(c,'members',{selection});
     const job=await run(c,'ask',{selection,question,inference:'local'});
     if(job.id)for(let i=0;i<60;i++){
      const r=await run(c,'result',{selection,id:job.id});
      if(!['queued','synthesizing'].includes(r.state))break;
      await new Promise(resolve=>setTimeout(resolve,2000));
     }
    }
   }
  }
 }
 console.log(JSON.stringify(results));
 process.exit(0);
}
if(process.argv[5]==='sources'){
 if(database==='live'){
  const inventory=await get('inventory?kind=dataset');
  const scopes=new Map(inventory.datasets.map(c=>[JSON.stringify([c.account,c.project]),c]));
  for(const c of scopes.values()){
   const card={...c,title:c.project};
   await run(card,'inspect_coverage');
   for(const kind of ['run','metric','state']){
    const list=await run(card,'records',{kind,freeze:true,limit:'100'});
    for(const h of list.hits?.slice(0,3)||[])await run(card,'record',{version:String(h.version)});
   }
  }
  for(const c of catalog.documentScopes||[]){
   const card={...c,title:c.project};
   await run(card,'inspect_coverage');
   await run(card,'records',{limit:'100'});
  }
 }
 const logs=readFileSync(process.argv[6],'utf8').trim().split('\n').map(JSON.parse);
 const g=logs.find(r=>r.id==='graph');
 if(!g?.data?.files)throw Error('Graph inventory required');
 const files=Object.values(g.data.files).filter(f=>f.key);
 const docs=logs.find(r=>r.id==='inspect')?.data?.records?.filter(r=>r.id.startsWith('doc:'))||[];
 for(const doc of docs){
  const id=doc.id.slice(4),card={account:g.body.account,title:doc.label};
  await run(card,'document',{id,page:'1'});
  await run(card,'original',{documentId:id});
 }
 for(const f of [...files.filter(f=>f.status==='stored').slice(0,3),...files.filter(f=>f.status!=='stored').slice(0,3)]){
  await run({account:g.body.account,title:'Attachment marked '+f.status},'original',{fileKey:f.key});
 }
 for(const c of catalog.projects){
  await run({...c,title:c.project},'topics',{action:'settings'});
 }
 process.exit(0);
}
if(process.argv[5]==='pairs'){
 const pairs=[
  ['Test weighted algorithm signals','Evaluate voting ensemble','How many algorithms did I propose combining in each conversation? Which idea involved tuning a weight?','Which one proposed voting, and did I say it already improved performance?'],
  ['Design brainstorming agent','Design nature-inspired brainstorm','Compare the user interaction I requested with the natural system I wanted to learn from.','Which request asked about ant colonies?'],
  ['Set up remote Ray server','Enable scan cache in config','Separate the infrastructure request from the experiment configuration problem. What was missing in each?','Which issue was about an adapter submitting jobs?']
 ];
 if(database==='live')pairs.push(
  ['Choose IDE for Terraform IaC','Inventory workload-dev Terraform','Which original request was about editing infrastructure code, and which was about taking stock of an environment? Cite both.','Which request names the environment, and what is it called?'],
  ['Plan franki QA team','Analyze QA dashboard utilization','Compare what I wanted to plan with what I wanted to measure. Cite each request.','Which source concerns dashboard usage?'],
  ['Review Grok’s Quorum feedback','Analyze GPT market run performance','Which conversation asked for feedback review and which asked for run analysis? Identify the source for each.','Which request names the market run?']
 );
 for(const [left,right,...questions] of pairs){
  const anchors=[];
  const c=catalog.chats.find(c=>c.title===left);
  for(const title of [left,right]){
   const chat=catalog.chats.find(c=>c.title===title);
   const source=await run(chat,'conversation',{id:chat.id});
   const user=source.messages.find(m=>m.role==='user');
   const hits=await run(chat,'full-text',{query:user.body.trim().split(/\s+/).slice(0,18).join(' '),project_filter:c.project});
   const hit=hits.hits?.find(h=>h.record===chat.id&&h.part===user.turn);
   if(hit)anchors.push(hit.passage);
  }
  if(anchors.length!==2)continue;
  const selection=(await run(c,'select',{passages:anchors.join('\n')})).selection;
  if(!selection)continue;
  await run(c,'members',{selection});
  for(const question of questions){
   const job=await run(c,'ask',{selection,question,inference:'local'});
   if(job.id)await run(c,'result',{selection,id:job.id});
  }
 }
 process.exit(0);
}
if(process.argv[5]==='settle'){
 const rows=process.argv.slice(6).flatMap(path=>readFileSync(path,'utf8').trim().split('\n').map(JSON.parse));
 const jobs=new Map(rows.filter(r=>['ask','summary'].includes(r.id)&&r.data?.id).map(r=>[r.data.id,r]));
 for(const r of rows.filter(r=>r.id==='result'&&['completed','failed','unavailable'].includes(r.data?.state)))jobs.delete(r.body.id);
 const deadline=Date.now()+600000;
 while(jobs.size&&Date.now()<deadline){
  for(const [id,row] of jobs){
   const result=await run({...row.body,title:row.title,id:row.expected},'result',{selection:row.body.selection,id});
   if(['completed','failed','unavailable'].includes(result.state))jobs.delete(id);
  }
  if(jobs.size)await new Promise(resolve=>setTimeout(resolve,5000));
 }
 if(jobs.size)throw Error(jobs.size+' questions still outstanding after ten minutes');
 process.exit(0);
}
if(process.argv[5]==='reasoning'){
 const tasks=[
  ['Compare MLflow train vs val runs','What was the mean annualized return for train and validation in the whole matched dataset?','Give me both means after excluding the running pair.','Compare the average annual performance of matched fitting and holdout runs.',['15.30','52.79']],
  ['Compare MLflow train vs val runs','How many completed train and validation pairs were compared?','What was the denominator of the whole matched return comparison?','How many pairs remained after the unfinished run was left out?',['198']],
  ['Investigate missing Alpaca order','What metadata does paper-from-session backfill?','What does the paper replay do when the source has no account name?','Which session field was filled from the command-line account?',['metadata.account_name']],
  ['Investigate missing Alpaca order','Which test files verified the paper-from-session fix and how many passed?','Give me the two test counts reported for the paper session account change.','Which pipeline and CLI checks passed after the source session change?',['13','24','test_pipeline','test_run_cli']],
  ['Evaluate voting ensemble','Why did the assistant advise against global circuit breakers in the base Portfolio?','What responsibility did the discussion assign to a portfolio versus a global risk control?','Recover the design rationale for where to enforce circuit breakers.',['portfolio','risk']],
  ['Set up remote Ray server','Does the remote Ray cluster automatically receive generated feature code?','What prerequisite did the adapter have before a remote worker could run the feature?','Why was launching a Ray worker insufficient to distribute our code?',['code','cluster']],
  ['Build parallel Python test harness','What was the next planned step after Windows dependency resolution failed?','Where did the harness conversation leave the Ray dependency change?','What did the assistant say it would retry for the test harness?',['sync','ray']],
  ['Visualize LLM activations','What did I want the notebook to load and what analysis did I specify?','Reconstruct my first request for visualizing snapshots.','Which store and reduction method did I name?',['mongo','pca']],
  ['Investigate missing Alpaca order','Was the account name always overwritten or only filled if absent?','When would paper-from-session preserve an account already stored?','Distinguish backfilling session metadata from replacing it.',['existing','account']],
  ['Test weighted algorithm signals','Did my initial question propose a hyperparameter or report a measured gain?','What was hypothetical in my original two-strategy question?','Did I already have evidence for weighting when I first asked about it?',['hyperparameter','weight']]
 ];
 for(const [title,...fields] of tasks){
  const c=catalog.chats.find(c=>c.title===title);
  const facts=fields.pop();
  for(const [i,task] of fields.entries()){
   const id=['search','auto','investigate'][i];
   const data=await run(c,id,{task,project_filter:c.project,internal_only:true});
   const evidence=JSON.stringify(data.hits?.slice(0,5).map(h=>h.excerpt)||data.claims||[]).toLowerCase();
   appendFileSync(file,JSON.stringify({id:'rubric',title,mode:id,task,facts,matched:facts.filter(f=>evidence.includes(f)),stop:data.stop})+'\n');
  }
 }
 process.exit(0);
}
if(process.argv[5]==='followups'){
 const rows=readFileSync(process.argv[6],'utf8').trim().split('\n').map(JSON.parse);
 for(const row of rows.filter(r=>r.id==='ask'||r.id==='summary')){
  if(row.data?.id)await run({...row.body,id:row.expected,title:row.title},'result',{selection:row.body.selection,id:row.data.id});
 }
 for(const title of [cards[0][0],cards[7][0],cards[11][0]]){
  const c=catalog.chats.find(c=>c.title===title);
  const search=rows.find(r=>r.title===title&&r.id==='passages'&&r.data?.hits?.length);
  if(!search)continue;
  await run(c,'search_graph',{from:'project:'+c.project,to:'chat:'+c.id});
  const first=search.data.hits.find(h=>h.record===c.id);
  if(first?.event_time){
   const from=new Date(first.event_time),before=new Date(from.getTime()+1000);
   await run(c,'timeline',{eventFrom:from.toISOString(),eventBefore:before.toISOString(),project_filter:c.project});
   await run(c,'search',{task:search.body.query,knownBy:'2000-01-01T00:00:00Z',project_filter:c.project});
  }
  const passages=search.data.hits.filter(h=>h.project===c.project).slice(0,5).map(h=>h.passage);
  const selection=(await run(c,'select',{passages:passages.join('\n')})).selection;
  if(!selection)continue;
  await run(c,'members',{selection});
  await run(c,'members',{selection,query:search.body.query});
  for(const question of ['Which of these results directly records my original request? Cite the passage.','Compare the second result with the first. What detail does it add?','Which result proves I approved deployment to production?','Assess how well each selected result answers the original search.']){
   const job=await run(c,'ask',{selection,question,inference:'local',assess:question.startsWith('Assess how well')});
   if(!job.id)continue;
   for(let poll=0;poll<30;poll++){
    const r=await run(c,'result',{selection,id:job.id});
    if(!['queued','synthesizing'].includes(r.state))break;
    await new Promise(resolve=>setTimeout(resolve,2000));
   }
  }
 }
 for(const c of catalog.projects.slice(0,3)){
  const scope={...c,title:'Absent source control'};
  for(const id of ['record','cited-record','compare_records','document','original']){
   await run(scope,id,{version:'9223372036854775806',left:'9223372036854775805',right:'9223372036854775806',metric:'accuracy',source_project:c.project,id:'absent-document',documentId:'absent-document',page:'1'});
  }
 }
 process.exit(0);
}
if(['topics','topic-recovery'].includes(process.argv[5])){
 for(const scope of catalog.projects){
  const c={...scope,title:scope.project};
  let listing=await run(c,'topics',{action:'saved'});
  if(!listing.topics?.length)listing=await run(c,'topics',{action:'list'});
  const topics=listing.topics||[];
  for(const t of process.argv[5]==='topic-recovery'?topics.slice(0,2):topics){
   const member=t.members.find(m=>m.evidence?.some(e=>e.chat&&e.excerpt));
   if(!member)continue;
   const ref=member.evidence.find(e=>e.chat&&e.excerpt);
   const card={...scope,id:ref.chat,title:'Topic '+t.id.slice(0,12)};
   await run(card,'topics',{action:'describe',id:t.id});
   await run(card,'full-text',{query:ref.excerpt.split(/\s+/).slice(0,15).join(' '),project_filter:c.project});
  }
 }
 process.exit(0);
}
if(process.argv[5]==='inventory'){
 for(const c of catalog.projects){
  const project={...c,title:c.project};
  const listing=await run(project,'topics',{action:'list'});
  for(const topic of listing.topics||[]){
   await run(project,'topics',{action:'describe',id:String(topic.id)});
   if(topic.label||topic.name)await run(project,'search',{task:topic.label||topic.name,project_filter:c.project});
  }
  const records=await run(project,'records',{limit:'100'});
  const versions=records.hits||[];
  for(const v of versions.slice(0,3)){
   for(const id of ['record','cited-record'])await run(project,id,{version:String(v.version),source_project:c.project});
  }
  const metrics=versions.filter(v=>v.kind==='metric');
  if(metrics.length>=2)await run(project,'compare_records',{left:String(metrics[0].version),right:String(metrics[1].version),metric:metrics[0].metric||metrics[0].native_id});
  const rows=catalog.chats.filter(x=>x.project===c.project&&x.message_count>0);
  for(const chat of rows){
   const src=await run(chat,'conversation',{id:chat.id});
   const msg=src.messages?.find(m=>m.role==='user'&&m.body?.trim().length>20&&!/^#|^<|AGENTS\.md/.test(m.body.trim()));
   if(!msg)continue;
   // A quoted fragment measures recovery of a remembered request.
   const query=msg.body.trim().split(/\s+/).slice(0,16).join(' ');
   await run(chat,'full-text',{query,project_filter:c.project});
  }
  await run(project,'full-text',{query:'QZX-9137-absent-marker',project_filter:c.project});
  await run(project,'timeline',{eventBefore:'1900-01-01T00:00:00Z',project_filter:c.project});
 }
 process.exit(0);
}
for(const [i,[title,terms,query,question]] of cards.entries()){
 const c=catalog.chats.find(c=>c.title===title);
 if(!c)throw Error('Missing source '+title);
 const source=await run(c,'conversation',{id:c.id});
 if(!source.messages?.length)throw Error('Source unavailable '+title);
 let anchor;
 for(const strategy of ['full-text','passages','vectors','recall-passages']){
  for(const q of [terms,query]){
   const result=await run(c,strategy,{query:q,project_filter:c.project});
   anchor??=result.hits?.find(h=>h.record===c.id)?.passage;
  }
 }
 await run(c,'search',{task:query,project_filter:c.project});
 for(const id of ['timeline','records','inspect_coverage','discover_sources','recall','topics']){
  await run(c,id,{query:terms,action:'list',limit:'10'});
 }
 if(i%4===0){
  for(const id of ['configured','auto','investigate','connections','guidance']){
   await run(c,id,{task:query+' '+question,project_brief:terms,project_filter:c.project,internal_only:true,mode:['standards','experiment','investigate'][Math.floor(i/4)%3]});
  }
  for(const id of ['inspect','graph','search_graph','search_arxiv'])await run(c,id,{from:terms,to:title,query:['principal component analysis','walk forward validation','ensemble learning','order execution'][i/4]});
 }
 if(anchor){
  for(const id of ['passage','cited-passage'])await run(c,id,{passage:anchor,source_project:c.project});
  const selection=(await run(c,'select',{passages:anchor})).selection;
  if(selection){
   await run(c,'members',{selection});
   for(const [id,q] of [['summary',''],['ask',question],['ask','Which words in the selected passage support that answer?']]){
    const job=await run(c,id,{selection,question:q,inference:'local'});
    if(job.id)for(let poll=0;poll<24;poll++){
     const result=await run(c,'result',{selection,id:job.id});
     if(!['synthesizing','queued'].includes(result.state))break;
     await new Promise(resolve=>setTimeout(resolve,2500));
    }
   }
  }
 }
}
