const field=(key,label,options={})=>({key,label,...options});
const text=(key,label)=>field(key,label,{required:true});
const choice=(key,label,choices)=>field(key,label,{choices});
const lines=(key,label)=>field(key,label,{type:'lines'});
const provider=choice('provider','Inference provider',['','local','openai','anthropic']);
const inference=choice('inference','Inference',['auto','local','remote']);
const query=text('query','Search terms');
const task=field('task','Question or decision',{type:'long',required:true});
const brief=field('project_brief','Project brief',{type:'long'});
const projectFilter=field('project_filter','Only search this project (optional)');
const timeFields=[field('eventFrom','Event from (inclusive, ISO timestamp)'),field('eventBefore','Event before (exclusive, ISO timestamp)'),field('knownBy','Known to Cortex by (ISO timestamp)')];
const research=[...timeFields,projectFilter,provider,lines('constraints','Constraints, one per line'),lines('unknowns','Unknowns, one per line'),
  field('references','Source references as a JSON array, e.g. [{"locator":"123"}]',{type:'json'}),
  field('resume','Previous investigation ID'),field('public_query','Public terms to send to arXiv'),
  field('internal_only','Use internal sources only',{type:'check'})];
const filters=[...timeFields,field('query','Search terms'),choice('kind','Record kind',['','run','metric','state']),field('status','Record status'),
  field('cutoff','Version cutoff'),field('asOf','As of (ISO timestamp with timezone)')];
const paging=[field('cursor','Page cursor'),field('limit','Page size (1–100)',{type:'number',min:1,max:100})];
const selection=text('selection','Selection ID');
const version=text('version','Source version ID');
const passage=text('passage','Passage ID');
const source=text('source_project','Project containing the citation');
const passageOptions=[...timeFields,query,projectFilter,field('groupChats','Group matching chat passages by exchange',{type:'check'})];
function method(id,label,tool,path,fields=[],options={}){
  return {id,label,tool,path,fields,...options};
}
export const methods=[
  method('connections','Find connections','find_connections','evidence/connections',[task,brief,provider,projectFilter,...timeFields,field('source_project','Source project'),choice('source_type','Source type',['passage','version']),field('source_id','Source ID (optional)')]),
  method('guidance','Get guidance','get_guidance','evidence/guidance',[{...brief,required:true},task,
    choice('mode','Guidance mode',['standards','experiment','investigate']),...research]),
  ...[['search','Search memory'],['investigate','Investigate across sources'],['auto','Route by intent'],['configured','Configured query mode']].map(([mode,label])=>
    method(mode,label,'memory_query','evidence/guidance',mode==='search'?[task,projectFilter,...timeFields]:[task,brief,...research],{defaults:{mode}})),
  ...[['passages','Hybrid passage search','hybrid'],['full-text','Full-text passage search','full_text'],['vectors','Vector similarity','vector'],['recall-passages','Hindsight passage search','hindsight']].map(([id,label,strategy])=>
    method(id,label,'memory_search_passages','evidence/passages',passageOptions,{defaults:{strategy}})),
  ...[['discover_sources','Cross-project discovery',[query]],['search_graph','Find evidence paths',[text('from','Starting entity'),text('to','Destination entity')]],
    ['compare_records','Compare measurements',[text('left','Left version ID'),text('right','Right version ID'),text('metric','Metric'),field('right_project','Right project (if different)')]],
    ['inspect_coverage','Inspect source coverage',[]],['search_arxiv','Search arXiv',[text('query','Public search terms sent to arXiv')]]].map(([id,label,fields])=>
      method(id,label,'memory_query_read','evidence/query-read',fields,{read:id})),
  method('timeline','Timeline','memory_search_passages','evidence/passages',[projectFilter,field('query','Search terms (optional)'),...timeFields,field('includeCoverage','Include project-wide date coverage by source',{type:'check'}),field('selection','Frozen selection ID (optional)'),field('topic','Saved topic ID (optional)'),choice('order','Time order',['oldest','newest']),...paging],{defaults:{strategy:'timeline'}}),
  method('records','Structured record search','memory_search','evidence/search',[...filters,...paging,field('freeze','Freeze the search cutoff',{type:'check'})]),
  method('recall','Hindsight recall','memory_recall','recall',[query]),
  method('topics','Topic discovery','memory_topics','topics',[choice('action','Operation',['list','saved','describe','settings']),field('id','Topic ID for describe'),field('allProjects','Include all projects',{type:'check'})]),
  method('graph','Knowledge graph','memory_graph','graph',[],{accountOnly:true}),
  method('inspect','Inspect records and links','memory_inspect','inspect',[choice('view','View',['','graph'])],{accountOnly:true}),
  method('select','Freeze a selection','memory_select','evidence/select',[...filters,lines('versions','Include version IDs, one per line'),lines('exclude','Exclude version IDs, one per line'),lines('passages','Or select passage IDs, one per line')]),
  method('members','Search a selection','memory_query_selection','evidence/members',[selection,field('query','Search terms'),...paging]),
  method('ask','Ask a selection','memory_investigate','evidence/ask',[selection,field('question','Question',{type:'long',required:true}),inference]),
  method('summary','Summarize a selection','memory_summarize_selection','evidence/ask',[selection,inference],{defaults:{question:'Summarize this selection'}}),
  method('result','Read investigation result','memory_investigation_result','evidence/result',[selection,text('id','Queued question ID')]),
  method('passage','Read a passage','memory_get_passage','evidence/passage',[passage,field('source_project','Source project (optional)')]),
  method('record','Read a source version','memory_get_evidence','evidence/get',[version,field('cutoff','Version cutoff'),field('asOf','As of (ISO timestamp with timezone)')]),
  method('cited-passage','Open a cited passage','get_guidance_passage','evidence/guidance-passage',[source,passage]),
  method('cited-record','Open a cited record','get_guidance_record','evidence/guidance-record',[source,version]),
  method('conversation','Read a conversation','memory_conversation','conversation',[text('id','Chat ID'),field('original','Request original conversation',{type:'check'})],{accountOnly:true}),
  method('document','Read a document page','memory_document_page','passage',[text('id','Document ID'),field('page','Page number',{type:'number',min:1,max:500,required:true,value:'1'})],{accountOnly:true}),
  method('original','Retrieve original file','memory_original','original',[field('documentId','Document ID'),field('fileKey','Or attachment file key')],{accountOnly:true})
];

export function requestBody(method,account,project,values){
  const body={account,...!method.accountOnly&&{project},...method.defaults};
  for(const f of method.fields){
    const v=values[f.key];
    if(f.type==='check'){if(v)body[f.key]=true;continue}
    if(!v?.trim())continue;
    const raw=v.trim();
    body[f.key]=f.type==='number'?Number(raw):f.type==='lines'?raw.split(/\r?\n/).map(s=>s.trim()).filter(Boolean):
      f.type==='json'?JSON.parse(raw):raw;
  }
  if(method.id==='connections'){
    if(body.source_id)body.anchor={project:body.source_project||project||'Unassigned',[body.source_type||'passage']:body.source_id};
    delete body.source_project;delete body.source_type;delete body.source_id;
  }
  if(method.id==='original' && Boolean(body.documentId)===Boolean(body.fileKey))throw Error('Enter either a document ID or an attachment file key.');
  if(method.id==='topics'&&body.action==='describe'&&!body.id)throw Error('Enter the ID returned by topic discovery.');
  if(method.read){
    const {account,project,...args}=body;
    return {account,project,tool:method.read,args,...method.read==='search_arxiv'&&{public_query:args.query}};
  }
  return body;
}
