import {kinds,filterKinds,presentStructured} from '../ingestion/content-catalog.mjs';
import {scopedTransaction} from './evidence.mjs';
import {permitsProject,searchScopes} from './account-scope.mjs';


const pageSize=25;
const bad=(message,code=400)=>{throw Object.assign(Error(message),{code})};
export const recordId=(...parts)=>JSON.stringify(parts);
export function parseRecordId(id){
  if(typeof id!=='string'||id.length>8192)bad('Invalid evidence ID');
  let parts;
  try{parts=JSON.parse(id)}catch{bad('Invalid evidence ID')}
  if(!Array.isArray(parts)||({chat:3,doc:2,structured:4})[parts[0]]!==parts.length||
     parts.some(p=>typeof p!=='string'||!p.length||p.length>2048))bad('Invalid evidence ID');
  return parts;
}

const chats=`SELECT 'chat' AS family,chat AS record,anchor AS part,title,'conversation' AS kind,
  source_project AS "sourceProject",project,classification_basis AS basis,revision::text,
  input_coverage AS "inputCoverage",processing_status AS "processingStatus",CASE WHEN processing_status='classified' THEN content_type END AS "knowledgeType",turn_ids AS "turnIds",evidence_turn AS "evidenceTurn",evidence_excerpt AS "evidenceExcerpt",
  'Chat history' AS source,coalesce((SELECT string_agg(t.body,E'\\n' ORDER BY n)
    FROM unnest(x.turn_ids) WITH ORDINALITY member(id,n) JOIN turns t ON t.account=x.account AND t.id=x.chat AND t.turn=member.id),'') AS body
  FROM classified_chat_exchanges x WHERE account=$1`;
const docs=`SELECT 'doc' AS family,d.id AS record,d.title,d.content_type AS kind,d.source_project AS "sourceProject",
  CASE WHEN d.project=d.filed_project THEN d.project_name END AS "projectName",d.filed_project AS project,d.filing_basis AS basis,d.basis AS "kindBasis",
  CASE WHEN d.filing_basis='owner' THEN 'owner' WHEN n.declaration->>'project' IS NOT NULL THEN 'authored'
    WHEN d.source_project='Unassigned' THEN 'unassigned' ELSE 'source_filing' END AS "filingBasis",d.filing_revision AS revision,d.suggested_project AS "suggestedProject",d.evidence_excerpt AS "evidenceExcerpt",d.kind AS source,d.references_json AS refs,d.coverage,d.diagnostic,d.url,
  (d.project='Unassigned' AND d.coverage='text' AND NOT coalesce(r.reviewed,false) AND r.source_revision IS DISTINCT FROM d.revision) AS awaiting,
  CASE WHEN n.declaration IS NOT NULL AND NOT n.declaration ? 'diagnostic' THEN
    regexp_replace(ltrim(content.original,chr(65279)),'^---[[:blank:]]*\r?\n.*?\n---[[:blank:]]*(\r?\n|$)','','s')
    ELSE content.original END AS body,content.original
  FROM filed_documents d JOIN documents raw USING(account,id) LEFT JOIN document_note_declarations n USING(account,id)
  LEFT JOIN document_project_reviews r USING(account,id)
  CROSS JOIN LATERAL (SELECT array_to_string(ARRAY(SELECT jsonb_array_elements_text(raw.pages)),E'\\n') AS original) content WHERE d.account=$1`;
const records=`SELECT 'structured' AS family,d.native_id AS record,d.title,d.content_type AS kind,d.project AS "sourceProject",
  d.project,d.basis,d.version::text AS revision,d.source,d.references_json AS refs,d.coverage,d.diagnostic,
  coalesce(v.payload->>'title',d.native_id) AS body,v.payload
  FROM classified_source_records d JOIN source_versions v ON v.version=d.version AND v.account=d.account AND v.project=d.project
  WHERE d.account=$1 AND d.project=current_setting('cortex.project',true)`;

function present(row){
  const {family,record,part,project,source,turnIds,body,refs,payload,url,original,...rest}=row;
  const id=family==='chat'?recordId(family,record,part):family==='doc'?recordId(family,record):recordId(family,project,source,record);
  return {id,record,project,source,filingBasis:rest.filingBasis??(family==='chat'?rest.basis:'source_filing'),kindBasis:rest.kindBasis??(family==='chat'?'source_kind':rest.basis),...rest,excerpt:row.excerpt??body?.slice(0,400)??''};
}

function safeLink(value){
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}
}
async function referencesFor(db,row,account,scopes){
  const refs=[];
  for(const ref of Array.isArray(row.refs)?row.refs:[]){
    if(!ref||typeof ref!=='object')continue;
    const url=safeLink(ref.url);
    if(ref.type==='git_revision'&&typeof ref.repository==='string'){
      const repo=ref.repository.replace(/^https:\/\/github\.com\//i,'').replace(/\.git$/i,'');
      if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||repo.split('/').some(p=>p==='.'||p==='..'))continue;
      if(!/^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(ref.commit)){
        refs.push({type:ref.type,title:ref.commit?repo+' @ '+ref.commit:repo,basis:'Cited by source; incomplete revision'});continue;
      }
      refs.push({type:ref.type,title:repo+' @ '+ref.commit.slice(0,12),url:'https://github.com/'+repo+'/commit/'+ref.commit,
        basis:(row.kind==='run'?'Recorded by run':'Cited by source')+(ref.dirty===true?' · uncommitted changes':''),dirty:ref.dirty??null});
    }else if(ref.type==='mlflow_run'){
      if(row.kind==='run'&&ref.run_id===row.record)continue;
      const matches=[];
      if(typeof ref.run_id==='string'&&typeof ref.tracking_instance==='string'&&ref.tracking_instance)for(const scope of scopes){
        await db.query("SELECT set_config('cortex.project',$1,true)",[scope]);
        const {rows}=await db.query(`SELECT project,source,native_id,version::text AS revision FROM classified_source_records
          WHERE account=$1 AND project=$2 AND native_id=$3 AND content_type='run' AND references_json @> $4::jsonb`,
          [account,scope,ref.run_id,JSON.stringify([{type:'mlflow_run',tracking_instance:ref.tracking_instance,...(ref.experiment_id&&{experiment_id:ref.experiment_id})}])]);
        matches.push(...rows);
      }
      const hit=matches.length===1?matches[0]:null;
      refs.push({type:ref.type,title:(ref.role?ref.role+' · ':'')+'Run '+(ref.run_id||''),...(url&&{url}),
        basis:hit?'Matched tracking instance and run ID':'Cited by source; run unverified',
        ...(hit&&{id:recordId('structured',hit.project,hit.source,hit.native_id),revision:hit.revision})});
    }else if(url)refs.push({type:'link',title:url,url,basis:'Cited by source'});
  }
  return refs;
}

export async function classifiedEvidence(pool,b,settings){
  if(['asOf','knownBy','cutoff','eventFrom','eventBefore','selection'].some(k=>b[k]!=null))bad('Filed evidence supports the current view only');
  const {kind='',query='',offset=0,id,revision,reviewOnly=false,excludeCurrent=false,project_filter:filter,summary=false}=b;
  const after=b.after;
  if(after!==undefined&&(summary||id!==undefined||offset||!Array.isArray(after)||after.length!==6||
    after.some(x=>typeof x!=='string'||x.includes('\0'))))bad('Invalid evidence cursor');
  if(typeof summary!=='boolean'||summary&&(id!==undefined||offset||query||kind||reviewOnly))bad('Summary requires a project scope only');
  if(filter!=null&&(typeof filter!=='string'||!filter.trim()||filter.length>512))bad('Invalid project filter');
  if(kind&&!kinds.some(k=>k.id===kind)||typeof query!=='string'||query.length>512||!Number.isSafeInteger(offset)||offset<0||
    offset>100000||typeof reviewOnly!=='boolean'||typeof excludeCurrent!=='boolean')bad('Invalid evidence filters');
  const key=id===undefined?null:parseRecordId(id);
  if(key&&(typeof revision!=='string'||!revision||revision.length>256))bad('Opening evidence requires its revision');
  return scopedTransaction(pool,b,async db=>{
    const scopes=await searchScopes(db,b.account,b.project,settings);
    const allowed=settings?.projectAccess?.[b.project]??[];
    // Include grants and the requested filter even if this project has no native passages yet.
    for(const p of [...allowed,...Object.keys(settings?.projects??{}),filter,...(key?.[0]==='structured'?[key[1]]:[])])
      if(p&&p!=='*'&&permitsProject(settings,b.project,p)&&!scopes.includes(p))scopes.push(p);
    if(filter&&!permitsProject(settings,b.project,filter))bad('Project outside scope',403);
    // Metadata-only records may have no hydrated passages.
    const {rows:native}=await db.query(`SELECT source_project AS project FROM classified_documents WHERE account=$1
      UNION SELECT source_project FROM classification_chats WHERE account=$1`,[b.account]);
    for(const {project} of native)if(project&&permitsProject(settings,b.project,project)&&!scopes.includes(project))scopes.push(project);
    const {rows:attributed}=await db.query(`SELECT DISTINCT filed_project AS project FROM filed_documents WHERE account=$1 AND source_project=ANY($2)
      UNION SELECT DISTINCT project FROM classified_chat_exchanges WHERE account=$1 AND source_project=ANY($2)`,[b.account,scopes]);
    for(const {project} of attributed)if(project&&permitsProject(settings,b.project,project)&&!scopes.includes(project))scopes.push(project);
    const filed=(filter?[filter]:scopes).filter(p=>!excludeCurrent||p!==b.project);
    const requested=filterKinds(kind);
    const groups=[];
    async function read(sql,which){
      if(key&&which!==key[0]||reviewOnly&&which==='structured')return;
      const args=[b.account,scopes,filed,requested,query];
      let where=' "sourceProject"=ANY($2) AND project=ANY($3) AND ($4::text[] IS NULL OR kind=ANY($4)) AND ($5=\'\' OR strpos(lower(title),lower($5))>0 OR strpos(lower(body),lower($5))>0)';
      const review=which==='doc'?'"suggestedProject"=ANY($2)':which==='chat'?"basis='inferred'":'false';
      if(summary){
        const pending=which==='chat'?`"processingStatus" IN ('pending','deferred')`:which==='doc'?'awaiting':'false';
        const {rows}=await db.query(`SELECT project,kind,count(*)::int AS total,
          count(*) FILTER (WHERE ${pending})::int AS pending,
          count(*) FILTER (WHERE ${review})::int AS review
          FROM (${sql}) e WHERE "sourceProject"=ANY($2) AND project=ANY($3)
          GROUP BY project,kind`,args.slice(0,3));
        groups.push(...rows);
        return;
      }
      if(reviewOnly)where+=' AND '+review;
      if(key){
        const fields=which==='chat'?['record','part']:which==='doc'?['record']:['project','source','record'];
        for(const [i,field] of fields.entries()){args.push(key[i+1]);where+=' AND '+field+'=$'+args.length}
      }
      if(after){
        args.push(after);
        where+=` AND ARRAY[title,project,source,record,${which==='chat'?'part':"''"},family]::text[] COLLATE "C" > $${args.length}::text[]`;
      }
      args.push(key?1:offset+pageSize+1);
      // Return bodies only for detail. Sorting uses the same bytewise ID components at merge time.
      const order="title COLLATE \"C\",project COLLATE \"C\",source COLLATE \"C\",record COLLATE \"C\""+(which==='chat'?',part COLLATE "C"':'');
      const fields=which==='chat'?'part,"inputCoverage","processingStatus","knowledgeType","evidenceTurn","evidenceExcerpt"':
        which==='doc'?'coverage,diagnostic,"projectName","kindBasis","filingBasis","suggestedProject","evidenceExcerpt"':'coverage,diagnostic';
      const details=!key?'':which==='chat'?', "turnIds"':which==='doc'?', body,CASE WHEN original<>body THEN original END AS original,refs,url':',payload,refs';
      const {rows}=await db.query(`SELECT family,record,title,kind,"sourceProject",project,basis,revision,source,${fields},
        left(body,400) AS excerpt${details} FROM (${sql}) e WHERE ${where} ORDER BY ${order} LIMIT $${args.length}`,args);
      for(const summary of rows){
        if(summary.suggestedProject&&!permitsProject(settings,b.project,summary.suggestedProject)){
          delete summary.suggestedProject;delete summary.evidenceExcerpt;
        }
        groups.push(summary);
      }
    }
    if((!key||key[0]==='chat')&&(!requested||requested.includes('conversation')))await read(chats,'chat');
    if(!key||key[0]==='doc')await read(docs,'doc');
    if(!key||key[0]==='structured')for(const scope of filed){
      await db.query("SELECT set_config('cortex.project',$1,true)",[scope]);
      await read(records,'structured');
    }
    if(summary){
      const counts={total:0,classified:0,unclassified:0,pending:0,review:0};
      for(const g of groups){
        counts.total+=g.total;
        counts[g.kind==='unclassified'?'unclassified':'classified']+=g.total;
        counts.pending+=g.pending;
        counts.review+=g.review;
      }
      return {counts,groups,kinds};
    }
    if(key){
      const row=groups[0];
      if(!row)bad('Evidence unavailable',404);
      if(row.revision!==revision)bad('Evidence changed. Refresh the results.',409);
      const item=present(row);
      if(row.family==='chat'){
        item.turns=(await db.query(`SELECT t.turn AS id,t.role,t.body AS text FROM unnest($3::text[]) WITH ORDINALITY m(id,n)
          JOIN turns t ON t.account=$1 AND t.id=$2 AND t.turn=m.id ORDER BY n`,[b.account,row.record,row.turnIds])).rows;
      }else if(row.family==='doc'){item.text=row.body;if(row.original)item.originalText=row.original;item.url=safeLink(row.url)}
      else Object.assign(item,presentStructured(row.source,row.payload));
      await db.query("SELECT set_config('cortex.project',$1,true)",[row.sourceProject]);
      const locator=row.family==='structured'?`kind='structured' AND record=jsonb_build_array($3::text,$4::text,$5::text)::text`:
        row.family==='chat'?"kind='chat' AND record=$3 AND part=ANY($4::text[])":"kind IN ('document','document-info') AND record=$3";
      const identity=row.family==='structured'?[row.sourceProject,row.source,row.record]:row.family==='chat'?[row.record,row.turnIds]:[row.record];
      const passages=(await db.query(`SELECT passage::text,project,record,part,kind,excerpt,count(*) OVER()::int AS total
        FROM hydrated_passages WHERE account=$1 AND project=$2 AND current AND ${locator} ORDER BY passage::bigint LIMIT 200`,
        [b.account,row.sourceProject,...identity])).rows;
      item.passageCount=passages[0]?.total??0;
      item.passages=passages.map(({total,...passage})=>passage);
      item.references=await referencesFor(db,row,b.account,scopes);
      return {items:[item],more:false,kinds};
    }
    const cmp=(a,b)=>Buffer.compare(Buffer.from(a??''),Buffer.from(b??''));
    groups.sort((a,b)=>cmp(a.title,b.title)||cmp(a.project,b.project)||cmp(a.source,b.source)||cmp(a.record,b.record)||cmp(a.part,b.part)||cmp(a.family,b.family));
    const page=groups.slice(offset,offset+pageSize),last=page.at(-1),more=groups.length>offset+pageSize;
    const next=more?[last.title,last.project,last.source,last.record,last.part??'',last.family]:undefined;
    return {items:page.map(present),more,next,kinds};
  });
}
