import {removeRunObject} from '../ingestion/file-store.mjs';
import {removeRunBank,liveBank} from '../hindsight.mjs';
import {hash} from '../search/topic-clusters.mjs';

import pg from 'pg';
import {unlink} from 'node:fs/promises';
import {databaseUrl} from './ingest-databases.mjs';

async function removeChatOriginals(db,base){
  const {rows}=await db.query("SELECT DISTINCT source_archive->>'sha256' AS sha FROM chats WHERE source_archive IS NOT NULL");
  const hashes=new Set(rows.map(r=>r.sha));
  if(!hashes.size)return;
  if([...hashes].some(sha=>!/^[0-9a-f]{64}$/.test(sha)))reject(409,'Invalid live archive receipt');
  await db.query('LOCK TABLE ingest_runs IN SHARE MODE');
  const runs=await db.query('SELECT name,status FROM ingest_runs');
  for(const {name,status} of runs.rows){
    if(['loading','deleting'].includes(status))reject(409,'Wait for saved ingest activity to finish, then retry');
    const saved=new pg.Client({connectionString:databaseUrl(base,name)});
    await saved.connect();
    try{
      if((await saved.query("SELECT to_regclass('chats') AS rel")).rows[0].rel){
        const refs=await saved.query("SELECT DISTINCT to_jsonb(c)->'source_archive'->>'sha256' AS sha FROM chats c WHERE to_jsonb(c)->'source_archive'->>'sha256'=ANY($1)",[[...hashes]]);
        for(const {sha} of refs.rows)hashes.delete(sha);
      }
    }finally{await saved.end()}
  }
  for(const sha of hashes)try{await unlink('/var/lib/cortex-chats/'+sha)}catch(e){if(e.code!=='ENOENT')throw e}
}
const reject=(code,message)=>{throw Object.assign(Error(message),{code})};
export async function changeLiveIngest(pool,{action,confirm}){
  if(action!=='resume' && (action!=='reset'||confirm!=='RESET LIVE'))reject(400,'Type RESET LIVE to confirm');
  const db=await pool.connect();
  let step;
  try{
    if(!(await db.query('SELECT pg_try_advisory_lock(119734,3) AS ok')).rows[0].ok)reject(409,'Live reset already in progress');
    const phase=(await db.query('SELECT phase FROM live_ingest_gate WHERE id')).rows[0].phase;
    if(action==='resume'){
      if(phase==='resetting')reject(409,'Retry the unfinished reset before resuming');
      await db.query("UPDATE live_ingest_gate SET phase='active' WHERE id");
      return {phase:'active'};
    }
    if(phase==='paused')return {phase};
    const bank=liveBank();
    if(/^ingest_/.test(bank))reject(409,'Live Hindsight bank overlaps the saved-ingest namespace');
    await db.query("UPDATE live_ingest_gate SET phase='resetting' WHERE id");
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(119734,2)');
    step="checking and removing live chat originals";
    await removeChatOriginals(db,pool.options.connectionString);
    step="removing live file objects";
    const objects=await db.query('SELECT id,bucket,version FROM file_objects FOR UPDATE');
    for(const object of objects.rows)await removeRunObject(object);
    step="removing the live Hindsight banks";
    await removeRunBank(bank);
    step="clearing live database tables";
    const accounts=await db.query('SELECT account FROM chats UNION SELECT account FROM documents UNION SELECT account FROM projects UNION SELECT account FROM workspace_names UNION SELECT account FROM source_enrollment');
    const keys=accounts.rows.map(({account})=>hash(['live','',account]));
    const scopes=await db.query('DELETE FROM topic_discoveries WHERE workspace_key=ANY($1) RETURNING scope_key,clusters',[keys]);
    for(const row of scopes.rows){
      for(const table of ['topic_edits','topic_names'])await db.query('DELETE FROM '+table+' WHERE scope_key=$1',[row.scope_key]);
      await db.query("DELETE FROM topic_descriptions d WHERE topic_key=ANY($1) AND NOT EXISTS (SELECT FROM topic_discoveries s,jsonb_array_elements(s.clusters) c WHERE c->>'id'=d.topic_key)",[row.clusters.map(c=>c.id)]);
    }
    await db.query("DELETE FROM investigation_runs WHERE bank='live'");
    await db.query("DELETE FROM connection_suggestions WHERE bank='live'");
    await db.query("DELETE FROM worker_chat_requests WHERE database_name IN ('','live')");
    const embeddings=(await db.query("SELECT to_regclass('passage_embeddings') AS rel")).rows[0].rel;
    await db.query(`TRUNCATE document_project_reviews, exchange_deferrals, exchange_queue, exchange_predictions, exchange_corrections, chats, turns, documents, document_note_declarations, file_objects, attachment_blobs, artifact_knowledge,
      chat_files, chat_research_digests, document_links, turn_links, link_edits, hindsight_chats,
      hindsight_documents, hindsight_passage_receipts, archive_passages, passage_sections, passage_clock_history,
        source_records, source_versions, source_changes, source_coverage, publication_refs, publication_feeds, evidence_sets, evidence_set_members,
      evidence_questions, research_import_skips, shadow_decisions, import_decisions, maintenance_sweeps,
      maintenance_items, maintenance_reviews, markdown_scans, markdown_staging, google_drive_cursor, investigation_publications${embeddings?', passage_embeddings':''}`);
    await db.query('UPDATE watched_folders SET checked=NULL,errors=NULL,upload_errors=NULL,scheduled_scan=NULL');
    await db.query('UPDATE state SET revision=revision+1 WHERE id=1');
    await db.query("UPDATE live_ingest_gate SET phase='paused' WHERE id");
    await db.query('COMMIT');
    return {phase:'paused'};
  }catch(error){
    await db.query('ROLLBACK');
    if(!step||Number.isInteger(error.code))throw error;
    const code=/^[0-9A-Z]{5}$/.test(error.code)?' (database code '+error.code+')':'';
    reject(503,'Live reset stopped while '+step+code+'. Live imports remain blocked. Retry the reset after resolving the error.');
  }
  finally{await db.query('SELECT pg_advisory_unlock(119734,3)');db.release()}
}
