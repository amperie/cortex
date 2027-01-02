import {timeInput} from './search/time-window.mjs';
import {publicationInput} from './search/publications.mjs';
import {config} from './config.mjs';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {z} from 'zod';
import {registerOperations,callApi} from './mcp-operations.mjs';
import {log} from './logging.mjs';
import {guidanceInput} from './guidance/guidance.mjs';

const {CORTEX_URL,CORTEX_TOKEN,CORTEX_ACCOUNT:account,CORTEX_PROJECT:project="Unassigned"}=process.env;
if(!CORTEX_URL || !account)throw Error('Set CORTEX_URL and CORTEX_ACCOUNT');
const url=new URL(CORTEX_URL);
if(url.protocol!=='https:' && !(url.protocol==='http:' && (!CORTEX_TOKEN||['127.0.0.1','localhost','[::1]'].includes(url.hostname))))throw Error('HTTPS or loopback required');
const server=new McpServer({name:'cortex-evidence',version:'1.0.0'});
function register(name,op,description,inputSchema,defaults={}){
  if(process.env.CORTEX_MCP_PROFILE==='worker')return;
  server.registerTool(name,{description,inputSchema},async input=>{
    const response=await callApi(name,new URL('/api/evidence/'+op,url),{method:'POST',redirect:'error',
      headers:{...(CORTEX_TOKEN&&{authorization:'Bearer '+CORTEX_TOKEN}),'content-type':'application/json',...((op.startsWith('guidance')||['classified','discussions','search','get','query-read','passages','passage','connections','connection-feedback'].includes(op))&&process.env.CORTEX_DATABASE&&{'x-cortex-database':process.env.CORTEX_DATABASE})},
      body:JSON.stringify({...defaults,...input,account,project}),signal:AbortSignal.timeout(['guidance','connections','publications'].includes(op)?Math.max(120000,((config.investigation?.budgets.deadlineSeconds??120)+(config.investigation?.transportGraceSeconds??30))*1000):15000)});
    if(!response.ok) return {isError:true,content:[{type:'text',text:'Evidence request failed ('+response.status+')'}]};
    return {content:[{type:'text',text:JSON.stringify(await response.json())}]};
  });
}
const version=z.string().regex(/^[1-9][0-9]{0,17}$/);
if(!process.env.CORTEX_DATABASE)register('memory_publications','publications','List enrolled Researcher sources with no arguments. Pass source and optional query or kind to search. State, measurement and artifact details require kind or query. Open exact evidence with source, kind, id and revision. Use next with the same filters to continue.',publicationInput);
register('find_connections','connections','Explore a decision or source passage for transferable ideas across your work. Returns up to three reviewed connections with evidence, limits and next actions.',{...timeInput,task:guidanceInput.task,project_brief:guidanceInput.project_brief.optional(),project_filter:guidanceInput.project_filter,provider:guidanceInput.provider,anchor:z.union([z.object({project:z.string().min(1),passage:version}).strict(),z.object({project:z.string().min(1),version}).strict()]).optional()});
register('connection_feedback','connection-feedback','Save a connection with your rationale, dismiss it, or list saved connections.',{action:z.enum(['save','dismiss','list']),id:z.string().uuid().optional(),rationale:z.string().max(1000).default('')});
register('get_guidance','guidance','Get Pablo’s applicable instructions and cited design precedents. Describe the project for someone unfamiliar with it: its users, workflow, architecture, component responsibilities and intended changes. Explain the decision, constraints and unknowns. Supply enrolled references when useful. Use investigate mode for multi-step evidence gathering across datasets, graph paths, topics and external sources. For a single-pass research decision use experiment mode to request a hypothesis, decisive comparison, decision criterion and cited evidence. Include prior measurements and limits on the next experiment.',guidanceInput);
register('memory_query','guidance','Search or investigate a question across permitted datasets. Supply public_query only for approved external arXiv search.',{
  ...guidanceInput,project_brief:z.string().max(6000).optional(),mode:z.enum(['search','investigate','auto','configured']).default('configured')
});
register('memory_query_read','query-read','Run one configured investigation read directly: account-wide discovery, evidence paths, metric comparison, coverage or a public arXiv query.',{tool:z.string().min(1),args:z.record(z.unknown()),public_query:z.string().max(512).optional()});
register('memory_save_external','save-candidate','Save a selected external candidate to the calling project on explicit user request.',{handle:z.string().uuid(),destination:z.string().min(1).max(512).optional()});
register('get_guidance_record','guidance-record','Open a versioned structured source cited by an investigation in the account knowledge base.',{source_project:z.string().min(1).max(512),version});
register('get_guidance_passage','guidance-passage','Open a current source passage returned by get_guidance in the account knowledge base.',{source_project:z.string().min(1).max(512),passage:version});
register('memory_read_discussion','discussions','Preview reconstructed chat sections or reopen a section or conversation using its revision.',{passages:z.array(z.string().regex(/^[1-9]\d{0,17}$/)).min(1).max(200),mode:z.enum(['preview','segment','chat']).optional(),revision:z.string().optional()});
register('memory_find_classified','classified','Find work by filed project and evidence kind. Open an exact result with its ID and revision to inspect the original exchange, document, or experiment. Request summary for scoped counts instead of records.',{summary:z.boolean().optional(),after:z.array(z.string()).length(6).optional(),query:z.string().max(512).optional(),kind:z.string().optional(),project_filter:z.string().optional(),excludeCurrent:z.boolean().optional(),offset:z.number().int().nonnegative().optional(),id:z.string().optional(),revision:z.string().optional()});
register('memory_search_passages','passages','Search all visible account passages using full-text, pgvector and enrolled Hindsight recall. Returns ranked excerpts, matched channels, channel availability and passage IDs for memory_get_passage. Timeline returns chronological source events; includeCoverage reports the date basis across the selected projects; query is optional in timeline mode.',{...timeInput,includeCoverage:z.boolean().optional(),selection:z.string().uuid().optional(),topic:z.string().max(128).optional(),order:z.enum(['oldest','newest']).optional(),cursor:z.string().max(512).optional(),limit:z.number().int().min(1).max(100).optional(),query:z.string().trim().max(1000).optional(),strategy:z.enum(['hybrid','full_text','vector','hindsight','timeline']).optional(),groupChats:z.boolean().optional(),project_filter:z.string().min(1).optional()});
register('memory_get_passage','passage','Open an exact cited passage by its passage ID. Returns the excerpt, native record and turn or page, character offsets and current-version flag.',{passage:version,source_project:z.string().min(1).optional()});
if((process.env.CORTEX_MCP_PROFILE||'project')==='project')server.registerTool('memory_topics',{
  description:'Discover, describe or curate topics in the configured project and database. List before describing or editing. Edits require the returned revision.',
  inputSchema:{action:z.enum(['list','saved','describe','curate','settings','set_threshold']),threshold:z.number().min(0).max(1).optional(),id:z.string().optional(),revision:z.string().optional(),
    edit:z.enum(['rename','dismiss','merge','split']).optional(),name:z.string().optional(),other:z.string().optional(),members:z.array(z.string()).optional()}
},async input=>{
  const r=await callApi('memory_topics',new URL('/api/topics',url),{method:'POST',
    headers:{...(CORTEX_TOKEN&&{authorization:'Bearer '+CORTEX_TOKEN}),'content-type':'application/json',...(process.env.CORTEX_DATABASE&&{'x-cortex-database':process.env.CORTEX_DATABASE})},
    body:JSON.stringify({...input,account,project}),signal:AbortSignal.timeout(120000)});
  return {isError:!r.ok,content:[{type:'text',text:await r.text()}]};
});
const cutoff=z.string().regex(/^(0|[1-9][0-9]{0,17})$/).optional();
const filter={...timeInput,cutoff,query:z.string().max(512).optional(),kind:z.enum(['state','metric','run']).optional(),status:z.string().max(64).optional(),asOf:z.string().datetime({offset:true}).optional()};
register('memory_search','search','Search enrolled source records in this project.',{...filter,freeze:z.boolean().optional(),cursor:z.string().optional(),limit:z.number().int().min(1).max(100).optional()});
register('memory_get_evidence','get','Read a cited source version and its native-ID connections.',{version,cutoff,asOf:filter.asOf});
register('memory_select','select','Freeze matching records for a question.',{...filter,passages:z.array(version).min(1).max(10000).optional(),versions:z.array(version).optional(),exclude:z.array(version).optional()});
register('memory_investigate','ask','Queue a bounded investigation on the selected evidence.',{selection:z.string().uuid(),question:z.string().min(1).max(2000),inference:z.enum(["auto","local","remote"]).optional()});
register('memory_investigation_result','result','Read the result and coverage of a queued question.',{selection:z.string().uuid(),id:z.string().uuid()});
register('memory_query_selection','members','Search or page through the visible members of a frozen selection.',{selection:z.string().uuid(),query:z.string().max(512).optional(),cursor:z.string().optional(),limit:z.number().int().min(1).max(100).optional()});
register('memory_summarize_selection','ask','Queue a backend summary of the selected evidence. Poll memory_investigation_result with the returned ID.',{selection:z.string().uuid(),inference:z.enum(['auto','local','remote']).optional()},{question:'Summarize this selection'});
registerOperations(server,process.env.CORTEX_MCP_PROFILE||'project',{url,token:CORTEX_TOKEN,account,project});
await server.connect(new StdioServerTransport());
log.info('mcp.connected',{profile:process.env.CORTEX_MCP_PROFILE||'project'});
