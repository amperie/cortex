import {z} from 'zod';
import {noteTypes} from './ingestion/note-declaration.mjs';
import {log} from './logging.mjs';

export async function callApi(tool,url,options){
  log.debug('mcp.call_started',{tool});
  try{
    const response=await fetch(url,options);
    const write=response.ok?log.info:response.status<500?log.warn:log.error;
    write('mcp.response',{tool,status:response.status});
    return response;
  }catch(error){
    log.error('mcp.transport_failed',{tool});
    throw error;
  }
}

const str=z.string(),opt=str.optional(),none={};
const doc={content_date:opt,date_basis:z.enum(['source_date','publication','paper_revision']).optional(),kind:z.enum(['website','pdf']),title:str,url:opt,text:opt,base64:opt,links:z.array(str).optional()};
// Non-project APIs retain their native authorization and scope. Enable them only on
// explicitly configured account-admin or worker MCP instances.
export const operations=[
  ['admin','container_status','GET','containers','Read the latest container health snapshot.',none],
  ['admin','github_import_commit','POST','github','Archive one exact revision of an enrolled GitHub repository alongside the current snapshot.',{action:z.literal('import-commit'),repo:z.string().regex(/^\d+$/),commit:z.string().regex(/^[a-f0-9]{40}$/)}],
  ['admin','github_status','GET','github','List GitHub connections and eligible accounts.',none],
  ['admin','agent_settings','GET','agent-settings','List workstation agents and settings.',none],
  ['admin','agent_package','GET','agent-package','Download the selected workstation agent ZIP as base64.',{device:str}],
  ['worker','agent_config','POST','agent-config','Read configuration for this workstation.',none],
  ['worker','worker_picker','POST','worker-picker','Poll for selected chats from the workstation catalog.',{poll:z.literal(true)}],
  ['worker','folder_file','POST','folder-file','Upload one file from a configured watched folder.',{folderId:str,path:str,revision:str,base64:str,metadata:z.array(z.object({folderId:str,path:str,body:str})).optional()}],
  ['admin','guidance_standards','POST','guidance-standards','List or revise owner-managed guidance. Supply the last observed revision for edits.',{action:z.enum(['list','revise']),id:opt,revision:z.number().int().optional(),entry:z.record(z.unknown()).optional()}],
  ['admin','drive_status','GET','drive','Read Google Drive setup and enrollment status.',none],
  ['admin','drive_setup','POST','drive','Configure the Google OAuth web client for this Cortex origin.',{clientId:str,secret:str}],
  ['admin','drive_start','GET','drive','Open the Cortex Drive sign-in page. After consent, choose Create one-time code for MCP folder selection.',none],
  ['admin','drive_claim','POST','drive','Claim the one-time folder selection code from Cortex Imports.',{code:str.length(43)}],
  ['admin','drive_folders','POST','drive','List or search authorized Drive folders after pairing.',{search:opt,page:opt}],
  ['admin','drive_connect','POST','drive','Import the selected Drive folder into the configured Cortex account.',{folder:str}],
  ['admin','drive_disconnect','POST','drive','Stop syncing the Drive connection for the configured Cortex account.',none],
  ['admin','watched_folders','GET','watched-folders','List watched source folders and eligible workspace workers.',none],
  ['admin','preview_folder_type','POST','watched-folders','Count current documents whose effective content type would change.',{action:z.literal('preview-default'),id:str,default_content_type:z.enum(noteTypes).nullable()}],
  ['admin','set_folder_type','POST','watched-folders','Change the default content type for a watched folder.',{action:z.literal('set-default'),id:str,default_content_type:z.enum(noteTypes).nullable(),previous_content_type:z.enum(noteTypes).nullable().optional()}],
  ['admin','save_watched_folder','POST','watched-folders','Configure a workspace source folder under the worker inbox.',{id:opt,device:str,folder:str,origin:opt,default_content_type:z.enum(noteTypes).nullable().optional(),kind:z.enum(['files','markdown','claude-export','chatgpt-export']),enabled:z.boolean()}],
  ['admin','databases','GET','databases','List preserved ingest databases and releases.',none],
  ['admin','live_ingest','POST','live-ingest','Reset live imported data with exact confirmation RESET LIVE, or resume live ingestion.',{action:z.enum(['reset','resume']),confirm:opt}],
  ['admin','review_classification','POST','classification-review','Review a live exchange or document filing using its current revision.',{id:str,revision:str,action:z.enum(['assign','inherit','clear']),targetProject:opt}],
  ['admin','delete_ingest','POST','delete-ingest','Permanently delete the named saved ingest. Confirmation must equal its exact name.',{name:str,confirm:str}],
  ['admin','ingest_sources','GET','manual-ingest','List configured sources and manual ingest status.',none],
  ['admin','browse_ingest_drive','POST','manual-ingest','List child folders on the mounted W11 Drive.',{action:z.literal('browse-drive'),folder:opt}],
  ['admin','save_ingest_schedule','POST','manual-ingest','Save a workspace schedule and source selections. Use the current revision from ingest_sources, or zero for a new schedule.',{action:z.literal('save-schedule'),account:str,enabled:z.boolean(),minutes:z.union([z.literal(15),z.literal(60),z.literal(720),z.literal(1440),z.literal(10080)]),revision:z.number().int().nonnegative(),allChats:z.boolean(),groups:z.array(str),sources:z.array(z.object({id:str,chatIds:z.array(str).optional(),folders:z.array(str).optional(),filter:opt}))}],
  ['admin','refresh_ingest_sources','POST','manual-ingest','Refresh the manual source catalog.',{action:z.literal('refresh')}],
  ['admin','rename_workspace','POST','manual-ingest','Set a workspace display name. An empty name restores the account ID.',{action:z.literal('rename-workspace'),account:str,displayName:z.string().max(100)}],
  ['admin','saved_chat_progress','POST','manual-ingest','Check the original chat selection against its saved database.',{action:z.literal('chat-progress'),name:str}],
  ['admin','resume_saved_chats','POST','manual-ingest','Resume unfinished chats in their original database.',{action:z.literal('resume-chats'),name:str}],
  ['admin','run_ingest','POST','manual-ingest','Check or run selected sources into live or a new ingest database.',{destination:z.enum(['live','new']),name:opt,verifyOnly:z.boolean().optional(),sources:z.array(z.object({id:str,filter:opt,folders:z.array(str).optional(),chatIds:z.array(str).optional(),enableOnce:z.boolean().optional()}))}],
  ['admin','replay_status','GET','replay-status','Read the production replay status.',none],
  ['admin','replay','POST','replay','Create a new production ingest database from the enrolled corpus.',{confirm:z.literal('CREATE INGEST')}],
  ['admin','inspect','POST','inspect','Inspect records and relationships for this account.',none],
  ['admin','maintenance','POST','maintenance','List proposals, inspect or start a sweep, or review a proposal in the configured scope.',{status:opt,action:opt,after:opt,scopes:z.literal(true).optional(),run:z.literal(true).optional(),runStatus:z.literal(true).optional(),decision:z.enum(['approve','deny','reverse']).optional(),fingerprint:opt}],
  ['admin','catalog','GET','catalog','Read the deployment catalog.',none],
  ['admin','inventory','GET','inventory','Browse importable sources, documents, chats and structured datasets.',{kind:opt,q:opt,offset:z.number().int().nonnegative().optional()}],
  ['admin','import_control','POST','import-control','Pause, enable or replay an import. Use memory_rule to select or deselect chats.',{kind:str,id:str,action:z.enum(['pause','enable','replay'])}],
  ['admin','remote_status','GET','remote-inference','Read the remote model switch.',none],
  ['admin','model_routing','GET','model-routing','List platform task routing, fallback model choices and current revisions.',none],
  ['admin','set_model_routing','POST','model-routing','Set platform routing for a task using a fallback choice ID and the observed revision. An empty fallback uses the configured order.',{task:str,local:z.boolean(),remote:z.boolean(),fallback:str,revision:z.number().int().nonnegative()}],
  ['admin','remote_set','POST','remote-inference','Enable or disable remote model use.',{enabled:z.boolean()}],
  ['admin','gpu_status','GET','local-inference','Inspect local inference allocation.',none],
  ['admin','gpu_set','POST','local-inference','Change local inference allocation.',{generation:z.union([str,z.number().int()]),enabled:z.boolean()}],
  ['admin','graph','POST','graph','Read the account knowledge graph.',none],
  ['admin','topics','POST','topics','Discover, inspect, or curate topics in the configured scope.',{
    action:z.enum(['list','saved','describe','curate','settings','set_threshold']).optional(),
    allProjects:z.boolean().optional(),threshold:z.number().min(0).max(1).optional(),id:opt,revision:opt,
    edit:z.enum(['rename','merge','split','dismiss']).optional(),name:opt,other:opt,members:z.array(str).optional()
  }],
  ['admin','link','POST','link','Add, correct or dismiss an account relationship.',{subject:opt,predicate:opt,object:opt,previous:z.object({subject:str,predicate:str,object:str}).optional(),dismiss:z.boolean().optional()}],
  ['both','document','POST','document','Import a document.',doc],
  ['admin','document_page','POST','passage','Read a document page.',{id:str,page:z.number().int()}],
  ['admin','original','POST','original','Read original bytes as base64.',{documentId:opt,fileKey:opt}],
  ['admin','recall','POST','recall','Recall from the enrolled account bank.',{query:str}],
  ['admin','conversation','POST','conversation','Open retained passages or the exact imported source conversation.',{id:str,original:z.boolean().optional()}],
  ['admin','review','POST','analysis-review','List or resolve import review decisions.',{action:z.enum(['keep','skip']).optional(),id:opt,turn:opt,jobKey:opt}],
  ['admin','import_mode','POST','import-mode','Set project import mode.',{mode:z.enum(['full','research'])}],
  ['admin','rule','POST','rule','Change an import rule, including erasure.',{id:str,scope:z.enum(['project','chat']),action:z.enum(['include','skip','erase'])}],
  ['worker','markdown_start','POST','markdown-start','Start a Markdown source scan.',{revision:str}],
  ['worker','markdown_body','POST','markdown-body','Stage verified note text for the active scan.',{revision:str,token:str,hash:str,body:str}],
  ['worker','markdown_sync','POST','markdown-sync','Reconcile a complete manifest for all enabled Markdown folders in this workspace.',{revision:str,token:str,files:z.array(z.object({folderId:str,path:str,key:str.nullable(),hash:str})),metadata:z.array(z.object({folderId:str,path:str,body:str})).optional()}],
  ['worker','watch','GET','watch','Wait for a policy revision change.',{revision:str}],
  ['worker','discover','POST','discover','Report a discovered chat.',{id:str,title:str,projectName:opt,feedKind:opt,needsManifest:z.boolean().optional()}],
  ['worker','import','POST','import','Upload an eligible turn batch.',{id:str,revision:str,turns:z.array(z.object({id:str,role:z.enum(['user','assistant']),text:str,at:opt,parent:opt,previousTurn:opt,previousHash:opt,hasOutputs:z.boolean().optional(),position:z.number().int().optional()})),complete:z.boolean().optional()}],
  ['worker','attachment','POST','attachment','Upload attachment status or bytes.',{id:str,turn:str,name:str,ref:str,status:str,revision:str,base64:opt}],
  ['worker','health','POST','health','Report feed health.',{kind:str,errors:z.number().int(),uploadErrors:z.number().int().nonnegative().optional(),folderId:str.optional(),revision:str.optional()}],
  ['worker','policy','POST','policy','Read or acknowledge the policy revision.',{ack:opt,inbox:z.boolean().optional()}]
];

export function registerOperations(server,profile,{url,token,account,project}){
  if(!['project','admin','worker'].includes(profile))throw Error('Unknown MCP profile');
  if(profile==='project')return;
  let driveCookie;
  for(const [role,name,method,path,description,inputSchema] of operations){
    if(role!==profile && role!=='both')continue;
    server.registerTool('memory_'+name,{description,inputSchema},async input=>{
      const target=new URL('/api/'+path,url);
      const headers={...(token&&{authorization:'Bearer '+token}),'content-type':'application/json'};
      const body={...input,account,project};
      if(path==='drive'){
        if(driveCookie)headers.cookie=driveCookie;
        if(method==='POST')body.action=name.slice('drive_'.length);
        if(name==='drive_setup')headers.origin=target.origin;
      }
      if(path==='maintenance' && process.env.CORTEX_DATABASE)headers['x-cortex-database']=process.env.CORTEX_DATABASE;
      if(name==='watch')target.searchParams.set('revision',input.revision);
      if(name==='inventory'||name==='agent_package')for(const [key,value] of Object.entries(input))target.searchParams.set(key,String(value));
      const response=await callApi('memory_'+name,target,{method,redirect:'error',signal:AbortSignal.timeout(name==='watch'?35000:60000),
        headers,body:method==='POST'?JSON.stringify(body):undefined});
      if(!response.ok)return {isError:true,content:[{type:'text',text:'API request failed ('+response.status+')'}]};
      if(name==='drive_claim'){
        const cookie=/^(cortex_drive=[\w-]+);/.exec(response.headers.get('set-cookie')||'');
        if(!cookie)throw Error('Missing Drive session');
        driveCookie=cookie[1];
      }
      if(name==='drive_connect')driveCookie=undefined;
      if(name==='drive_start'){
        const state=await response.json();
        return {content:[{type:'text',text:JSON.stringify({configured:state.configured,signInPage:new URL('/imports#drive-panel',state.callback||url).href})}]};
      }
      const text=(name==='original'||name==='agent_package')?JSON.stringify({base64:Buffer.from(await response.arrayBuffer()).toString('base64')}):await response.text();
      return {content:[{type:'text',text}]};
    });
  }
}
