import {createHash} from 'node:crypto';
import {researcherClient,reject} from './researcher.mjs';

function binding(s){
  return [s.account,s.project,JSON.stringify(['researcher',s.instance,s.dataset])];
}
export function digest({record}){
  // Policy changes invalidate the feed, but don't alter producer revision identity.
  return createHash('sha256').update(JSON.stringify(record)).digest('hex');
}
const scope='account=$1 AND project=$2 AND binding=$3';
async function stage(db,key,page){
  for(const {kind,id,revision,record} of page.items){
    const args=[...key,kind,id];
    if(!record){
      await db.query('DELETE FROM publication_refs WHERE '+scope+' AND kind=$4 AND native_id=$5',args);
      continue;
    }
    const terms=[kind,id,...Object.values(record.fields)].join(' ');
    await db.query(`INSERT INTO publication_refs(account,project,binding,kind,native_id,revision,status,terms,links,digest)
      VALUES($1,$2,$3,$4,$5,$6,$7,to_tsvector('simple',$8),$9,$10)
      ON CONFLICT(account,project,binding,kind,native_id) DO UPDATE SET revision=excluded.revision,
      status=excluded.status,terms=excluded.terms,links=excluded.links,digest=excluded.digest`,
      [...args,revision,record.status,terms,JSON.stringify(record.links),digest({record})]);
  }
}

async function ingest(db,client,key,prior,info){
  if(!prior)await db.query('DELETE FROM publication_refs WHERE '+scope,key);
  let last,changed=0;
  for await(const page of client.pages(info.policy,prior?.checkpoint,Number(prior?.watermark??0))){
    await stage(db,key,page);
    changed+=page.items.length;
    last=page;
  }
  if(!last?.complete)reject(502,'Incomplete Researcher sync');
  const inventory=last.last_complete_inventory?Date.parse(last.last_complete_inventory):null;
  if(changed||!prior||last.checkpoint!==prior.checkpoint||Date.parse(last.checked)!==prior.checked.getTime()||
      inventory!==(prior.inventory?.getTime()??null))
    await db.query(`INSERT INTO publication_feeds(account,project,binding,generation,policy,checkpoint,watermark,checked,inventory)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(account,project,binding) DO UPDATE SET
      generation=excluded.generation,policy=excluded.policy,checkpoint=excluded.checkpoint,
      watermark=excluded.watermark,checked=excluded.checked,inventory=excluded.inventory`,
      [...key,info.generation,info.policy,last.checkpoint,last.watermark,last.checked,last.last_complete_inventory]);
  return {changed,mode:prior?'changes':'snapshot',watermark:last.watermark,checked:last.checked,
    lastCompleteInventory:last.last_complete_inventory,policy:info.policy,generation:info.generation};
}

// A bounded sweep commits the checkpoint and all index changes together.
// The caller can read the same snapshot under the same lock before release.
export async function syncPublications(pool,source,read,request){
  if(source.enabled!==true||!source.account||!source.project)reject(403,'Inactive publication source');
  const key=binding(source);
  const db=await pool.connect();
  let synced=false;
  try{
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='5s'");
    await db.query("SELECT set_config('cortex.account',$1,true),set_config('cortex.project',$2,true)",key.slice(0,2));
    const {rows:[gate]}=await db.query('SELECT phase FROM live_ingest_gate WHERE id FOR SHARE');
    if(gate?.phase!=='active')reject(409,'Live ingest paused');
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(key)]);
    const client=researcherClient(source,request);
    const info=await client.describe();
    const {rows:[prior]}=await db.query('SELECT * FROM publication_feeds WHERE '+scope,key);
    if(prior&&Number(prior.policy)>info.policy)reject(409,'Researcher policy moved backwards');
    if(prior&&prior.generation!==info.generation)reject(409,'New Researcher generation requires re-enrollment');
    let coverage;
    if(prior&&Number(prior.policy)===info.policy){
      try{coverage=await ingest(db,client,key,prior,info);}
      catch(e){if(e.code!==409)throw e;}
    }
    coverage??=await ingest(db,client,key,null,info);
    synced=true;
    const result=read?await read({db,client,key,coverage}):coverage;
    await db.query('COMMIT');
    return result;
  }catch(error){
    // A stale page or withdrawn citation must not undo a complete sync.
    if(synced&&[404,409].includes(error.code)){
      await db.query('COMMIT');
      throw error;
    }
    if(error.code===403){
      // Purge the derived index under the same binding lock, even mid-page.
      try{
        await db.query('DELETE FROM publication_refs WHERE '+scope,key);
        await db.query('DELETE FROM publication_feeds WHERE '+scope,key);
        await db.query('COMMIT');
      }catch{await db.query('ROLLBACK').catch(()=>{});}
      throw error;
    }
    await db.query('ROLLBACK').catch(()=>{});
    throw error;
  }finally{db.release();}
}

export function schedulePublications(pool,sources,log){
  for(const [name,source] of Object.entries(sources??{})){
    if(source.enabled!==true||source.refreshSeconds==null)continue;
    const seconds=source.refreshSeconds;
    if(!Number.isInteger(seconds)||seconds<60||seconds>86400)throw Error('Invalid publication refresh interval');
    async function tick(){
      try{
        const {changed}=await syncPublications(pool,source);
        log.info('publications.synced',{name,changed});
      }catch(error){log.warn('publications.unavailable',{name,status:Number.isInteger(error.code)?error.code:500});}
      setTimeout(tick,seconds*1000).unref();
    }
    void tick();
  }
}
