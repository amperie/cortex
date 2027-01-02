import {z} from 'zod';
import {publicationKind,reject} from '../ingestion/researcher.mjs';
import {digest,syncPublications} from '../ingestion/publication-index.mjs';

const name=z.string().min(1).max(512);
const revision=z.number().int().safe().positive();
export const publicationInput={
  source:name.optional(),query:z.string().trim().max(512).optional(),kind:publicationKind.optional(),
  id:name.optional(),revision:revision.optional(),limit:z.number().int().min(1).max(25).optional(),
  after:z.number().int().safe().nonnegative().optional(),watermark:z.number().int().safe().nonnegative().optional()
};
const input=z.object({account:name,project:name,...publicationInput}).strict();
const scope='account=$1 AND project=$2 AND binding=$3';

async function mlflow(db,config,s,fields){
  if(!fields.tracker)return;
  const mapping=s.trackers?.[fields.tracker];
  const match=Object.values(config.syncSources??{}).find(x=>x.account===s.account&&x.project===s.project&&
    x.tracking_uri===mapping?.origin&&String(x.experiment_id)===mapping?.experiment);
  if(!mapping||!match)return {status:'unmapped'};
  const {rows:[run]}=await db.query(`SELECT v.version::text AS version FROM source_records r
    JOIN source_versions v ON v.version=r.current_version WHERE r.account=$1 AND r.project=$2 AND r.visible
    AND r.source='mlflow-runs' AND r.native_id=$3 AND v.payload->>'experiment'=$4`,
    [s.account,s.project,fields.run_id,mapping.experiment]);
  return run?{status:'linked',...run,lineage:'same run'}:{status:'unresolved'};
}

export async function publications(pool,config,body){
  const parsed=input.safeParse(body);
  if(!parsed.success)reject(400,'Invalid publication request');
  const {account,project,source,kind,id,revision:rev,query='',limit=10,after=0,watermark}=parsed.data;
  const entries=Object.entries(config.researcherSources??{}).filter(([,s])=>s.enabled===true&&s.account===account&&s.project===project);
  if(!source){
    if(Object.keys(body).some(k=>!['account','project'].includes(k)))reject(400,'Choose a publication source');
    return {sources:entries.map(([name])=>name)};
  }
  const s=entries.find(([name])=>name===source)?.[1];
  if(!s)reject(404,'Unknown publication source');
  if((id&&(!kind||query||after))||(rev&&!id)||(after&&watermark===undefined))reject(400,'Invalid publication locator');
  return syncPublications(pool,s,async ({db,key,client,coverage})=>{
    if(watermark!==undefined&&watermark!==coverage.watermark)reject(409,'Publication inventory changed. Restart search.');
    const resolve=(kind,id,revision)=>client.resolve(kind,id,Number(revision),coverage.policy);
    const base={source,account,project,instance:s.instance,dataset:s.dataset,coverage};
    if(id){
      const {rows:[current]}=await db.query('SELECT revision,digest FROM publication_refs WHERE '+scope+
        ' AND kind=$4 AND native_id=$5',[...key,kind,id]);
      if(!current||rev>coverage.watermark)reject(404,'Publication unavailable');
      const event=await resolve(kind,id,rev??current.revision);
      const isCurrent=event.revision===Number(current.revision);
      if(isCurrent&&digest(event)!==current.digest)reject(409,'Publication changed');
      const {rows}=await db.query(`SELECT kind,native_id AS id,revision,links FROM publication_refs WHERE ${scope}
        AND links @> $4::jsonb ORDER BY revision DESC LIMIT 51`,[...key,JSON.stringify([{kind,id}])]);
      const incoming=rows.slice(0,50).flatMap(r=>r.links.filter(l=>l.kind===kind&&l.id===id)
        .map(l=>({kind:r.kind,id:r.id,revision:Number(r.revision),relation:l.relation})));
      return {...base,event,current:isCurrent,currentIncoming:incoming,moreIncoming:rows.length>50,
        mlflow:await mlflow(db,config,s,event.record.fields)};
    }
    const {rows}=await db.query(`SELECT kind,native_id AS id,revision,digest FROM publication_refs WHERE ${scope}
      AND ($4::text IS NULL OR kind=$4) AND ($5='' OR terms @@ plainto_tsquery('simple',$5) OR native_id=$5)
      AND ($4::text IS NOT NULL OR $5<>'' OR kind NOT IN ('state','measurement','artifact'))
      AND ($6::bigint=0 OR revision<$6) ORDER BY revision DESC LIMIT $7`,[...key,kind??null,query,after,limit+1]);
    const hits=[];
    for(const row of rows.slice(0,limit)){
      const event=await resolve(row.kind,row.id,row.revision);
      if(digest(event)!==row.digest)reject(409,'Publication changed');
      hits.push(event);
    }
    return {...base,hits,more:rows.length>limit,next:rows.length>limit?{after:hits.at(-1).revision,watermark:coverage.watermark}:null};
  });
}
