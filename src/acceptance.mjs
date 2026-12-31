import {createHash} from 'node:crypto';
import {config} from './config.mjs';
import {graph} from './ingestion/knowledge.mjs';
import {applyReviews} from './maintenance/maintenance-review.mjs';

// Fold attachment-turn relationships after applying user edits. Keep their source locators.
export function conversationGraph(records,links){
  const parents=new Map();
  for(const id of records.keys())if(id.startsWith('turn:')){
    parents.set(id,'chat:'+JSON.parse(id.slice(5))[0]);records.delete(id);
  }
  const edges=new Map();
  for(const e of links){
    const subject=parents.get(e.subject)??e.subject,object=parents.get(e.object)??e.object;
    if(subject===object || !records.has(subject) || !records.has(object))continue;
    const key=JSON.stringify([subject,e.predicate,object]),prior=edges.get(key);
    if(prior){if(e.evidence)prior.evidence.push(...e.evidence)}
    else edges.set(key,{...e,subject,object,evidence:[...(e.evidence||[])]});
  }
  return {records:[...records.values()],links:[...edges.values()]};
}

export async function acceptanceSnapshot(pool,account,policyQuery,groupMessages=false,control=null) {
  const db=await pool.connect();

  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {nodes,links,files}=await graph(db,account);
    const records=new Map();
    function add(id,label,location,metadata={}) {
      records.set(id,{id,label,location,metadata});
    }
    function edge(subject,predicate,object,status='Stored reference') {
      if(!links.some(e=>e.subject===subject && e.predicate===predicate && e.object===object))links.push({subject,predicate,object,status});
    }
    for(const [id,label] of Object.entries(nodes)) add(id,label,id.startsWith('artifact:')?'artifact_knowledge':files[id]?'chat_files / attachment_blobs':'Cortex knowledge graph',files[id]||{});
    const rows=async sql=>(await db.query(sql,[account])).rows;
    const eligible=async sql=>rows(sql+" AND id IN(SELECT id FROM ("+policyQuery+") policy WHERE account=$1 AND effective='include')");
    for(const r of await eligible("SELECT id,title,project,feed_kind,imported,points,to_jsonb(chats)->'source_archive' AS archive FROM chats LEFT JOIN chat_research_digests USING(account,id) WHERE account=$1"))
      add('chat:'+r.id,r.title,'chats / chat_research_digests',r);
    if(control){
      const ids=[...records.values()].filter(r=>r.id.startsWith('chat:')).map(r=>r.metadata.id);
      if(ids.length)for(const row of (await control.query('SELECT chat,feed,device,path,member FROM chat_source_locations WHERE account=$1 AND chat=ANY($2) ORDER BY device',[account,ids])).rows){
        const m=records.get('chat:'+row.chat).metadata;
        if(!m.feed_kind||m.feed_kind===row.feed)(m.locations??=[]).push(row);
      }
    }
    if(!groupMessages)for(const r of await eligible('SELECT id,turn,decision FROM import_decisions WHERE account=$1')){
      const record=records.get('chat:'+r.id);
      if(record)(record.metadata.classifications??=[]).push({turn:r.turn,...r.decision});
    }
    const turns=await eligible('SELECT id,turn,role,body,coalesce(message_created,source_time,folder_created) AS event_time FROM turns WHERE account=$1'+(groupMessages?` AND (id,turn) IN (
      SELECT d.id,c->>'turn' FROM chat_research_digests d
      CROSS JOIN LATERAL jsonb_array_elements(NULLIF(to_jsonb(d)->'knowledge_groups','null'::jsonb)) g
      CROSS JOIN LATERAL jsonb_array_elements(g->'citations') c WHERE d.account=$1)`:''));
    const byTurn=new Map(turns.map(r=>[JSON.stringify([r.id,r.turn]),r]));
    const grouped=new Set();
    for(const r of await eligible("SELECT id,to_jsonb(d)->'knowledge_groups' AS groups FROM chat_research_digests d WHERE account=$1")){
      if(!Array.isArray(r.groups))continue;
      grouped.add(r.id);
      for(const g of r.groups){
        const citations=g.citations.map(c=>({...c,chat:r.id,event_time:byTurn.get(JSON.stringify([r.id,c.turn]))?.event_time,excerpt:byTurn.get(JSON.stringify([r.id,c.turn]))?.body.slice(c.start,c.end)}));
        if(!citations.length || citations.some(c=>!c.excerpt || (c.spanHash && c.spanHash!==createHash('sha256').update(JSON.stringify(c.excerpt)).digest('hex'))))continue;
        const id='knowledge:'+JSON.stringify([r.id,citations[0].turn,citations[0].start,...(g.method?[g.category,g.label]:[])]);
        add(id,g.label,'Grouped chat knowledge',{category:g.category,method:g.method,citations});
        edge('chat:'+r.id,'contains',id);
      }
    }
    if(!groupMessages)for(const r of turns) {
      if(grouped.has(r.id))continue;
      const id='turn:'+JSON.stringify([r.id,r.turn]);
      add(id,r.turn+' · '+r.role,'turns',r);
      edge('chat:'+r.id,'contains',id);
    }
    if(!groupMessages)for(const r of await eligible('SELECT id,turn,reason FROM research_import_skips WHERE account=$1')) {
      const id='skip:'+JSON.stringify([r.id,r.turn]);
      add(id,r.reason,'research_import_skips',r);
      edge('chat:'+r.id,'skipped',id);
    }
    const hasDrive=(await db.query("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='documents'::regclass AND attname='drive' AND NOT attisdropped) AS ok")).rows[0].ok;
    for(const r of await rows(`SELECT d.id,title,url,kind,first_seen,content_date,date_basis,to_jsonb(d)->'folder_source' AS folder_source,CASE WHEN kind='google-drive' THEN '[]'::jsonb ELSE pages END AS pages,${hasDrive?'d.drive':'NULL::jsonb'} AS drive,original_sha256,k.bucket,k.id AS object_id FROM documents d LEFT JOIN attachment_blobs b ON (b.account,b.sha256)=(d.account,d.original_sha256) LEFT JOIN file_objects k ON k.id=b.object_id WHERE d.account=$1`)) {
      const {pages,...meta}=r;
      add('doc:'+r.id,r.title,'documents',r.folder_source?{...meta,project:r.folder_source.project??'Unassigned',idea:r.folder_source.idea}:meta);
      if(r.drive?.parent)edge('doc:'+r.drive.parent,'contains','doc:'+r.id);
      pages.forEach((text,i)=>{
        const id='page:'+r.id+':'+(i+1);
        add(id,r.title+' · page '+(i+1),'documents.pages',{page:i+1,text});
        edge('doc:'+r.id,'contains',id);
      });
    }
    const key=(p,s,id)=>JSON.stringify([p,s,id]);
    for(const {project} of await rows('SELECT project FROM projects WHERE account=$1 ORDER BY project')) {
      add('project:'+project,project,'projects',{project});
      await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",[account,project]);
      const {rows:versions}=await db.query('SELECT r.source,r.native_id,v.version,v.payload,v.content_hash,v.event_time,v.time_basis,v.time_precision,v.first_observed_at FROM source_records r JOIN dated_source_versions v ON v.version=r.current_version WHERE r.account=$1 AND r.project=$2 AND r.visible',[account,project]);
      for(const r of versions) {
        const id=key(project,r.source,r.native_id);
        if(r.source.startsWith('mlflow-')){
          const connector=Object.values(config.syncSources??{}).find(s=>s.account===account&&s.project===project&&(!r.payload.experiment||s.experiment_id===r.payload.experiment));
          if(connector?.tracking_uri && /^https?:\/\//.test(connector.tracking_uri)){
            const tracker=new URL(connector.tracking_uri);
            if(!tracker.username&&!tracker.password)r.url=tracker.origin+tracker.pathname.replace(/\/$/,'')+'/#/experiments/'+encodeURIComponent(connector.experiment_id)+'/runs/'+encodeURIComponent(r.payload.run||r.native_id);
          }
        }
        add(id,r.payload.title,'source_records / source_versions',{project,...r});
        edge('project:'+project,'contains',id);
        const run=r.payload.run_reference || r.payload.run;
        if(run && versions.some(v=>v.source==='mlflow-runs' && v.native_id===run))
          edge(id,'references',key(project,'mlflow-runs',run));
      }
    }
    const reviewedLinks=await applyReviews(db,account,records,links);
    await db.query('COMMIT');
    return groupMessages?conversationGraph(records,reviewedLinks):{records:[...records.values()],links:reviewedLinks};
  } catch(error) {await db.query('ROLLBACK');throw error;}
  finally {db.release();}
}
