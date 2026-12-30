import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {XMLParser} from 'fast-xml-parser';
import {saveDocument} from '../ingestion/knowledge.mjs';
import {scopedTransaction} from '../search/evidence.mjs';

const list=v=>v==null?[]:Array.isArray(v)?v:[v];
const identifier=/^(?:\d{4}\.\d{4,5}|[a-z][a-z0-9.-]*\/\d{7})v[1-9]\d*$/i;
const fail=(message,code)=>{throw Object.assign(Error(message),{code})};
export function parseFeed(xml){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('Unexpected XML declaration',502);
  const feed=new XMLParser({parseTagValue:false}).parse(xml).feed;
  if(!feed)fail('Invalid arXiv feed',502);
  return list(feed.entry).flatMap(e=>{
    const id=String(e.id).replace(/^https?:\/\/arxiv\.org\/abs\//,'');
    if(!identifier.test(id)||typeof e.title!=='string'||typeof e.summary!=='string')return [];
    return [{origin:'external',source:'arxiv',id,url:'https://arxiv.org/abs/'+id,title:e.title.trim(),abstract:e.summary.trim(),
      authors:list(e.author).map(a=>a.name).filter(x=>typeof x==='string'),published:e.published,updated:e.updated,content:'metadata_and_abstract'}];
  });
}
const pools=new Map();
async function withSlot(cfg,read){
  let pool=pools.get(cfg.endpoint);
  if(!pool){pool={active:0,next:0,queue:[]};pools.set(cfg.endpoint,pool)}
  if(pool.active>=cfg.concurrency)await new Promise(resolve=>pool.queue.push(resolve));else pool.active++;
  try{
    const start=Math.max(Date.now(),pool.next);pool.next=start+cfg.minIntervalSeconds*1000;
    if(start>Date.now())await delay(start-Date.now());
    return await read();
  }finally{
    const resume=pool.queue.shift();if(resume)resume();else pool.active--;
  }
}
export function arxivTools(db,b,c,fetchImpl=fetch,projectDestinations=[]){
  const cfg=c.external.sources.arxiv,active=c.external.policy!=='disabled'&&c.external.destinations.includes('arxiv')&&(!!b.public_query||projectDestinations.includes('arxiv')&&c.external.policy==='when_requested_or_internal_gap')&&!b.internal_only;
  const found=new Map();
  async function search(terms){
    if(!active||typeof terms!=='string'||!terms.trim()||terms.length>512)fail('Public search terms required',400);
    const url=new URL(cfg.endpoint);
    if(url.protocol!=='https:'||!cfg.allowedHosts.includes(url.hostname)||url.username||url.password)fail('External destination unavailable',403);
    url.searchParams.set('search_query','all:'+terms);url.searchParams.set('max_results',String(cfg.resultLimit));
    for(let i=0;i<=cfg.retries;i++){
      const res=await withSlot(cfg,()=>fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(cfg.timeoutSeconds*1000)}));
      if((res.status===429||res.status>=500)&&i<cfg.retries){await res.body?.cancel();continue}
      if(!res.ok)fail('arXiv returned '+res.status,502);
      const chunks=[];let bytes=0;
      for await(const chunk of res.body){bytes+=chunk.length;if(bytes>1024*1024)fail('External feed too large',502);chunks.push(chunk)}
      const entries=parseFeed(Buffer.concat(chunks).toString()).slice(0,cfg.resultLimit);
      await db.query('DELETE FROM investigation_candidates WHERE expires<=now()');
      for(const e of entries){
        const {rows:[r]}=await db.query(`INSERT INTO investigation_candidates VALUES($1,$2,$3,'arxiv',$4,$5,now()+$6*interval '1 hour')
          ON CONFLICT(account,project,source,identifier) DO UPDATE SET entry=excluded.entry,expires=excluded.expires RETURNING handle,expires`,
          [randomUUID(),b.account,b.project,e.id,{...e,retrieved:new Date().toISOString()},c.trace.externalCandidateTtlHours]);
        found.set(e.id,{...e,...r});
      }
      return [...found.values()];
    }
  }
  return {enabled:active,async read(tool,a){
    if(tool==='arxiv_entry'){if(!found.has(a.id))fail('Unknown external candidate',404);return found.get(a.id)}
    const vocab=c.external.publicVocabulary??[];
    const terms=b.public_query||[...new Set(String(a.query??'').toLowerCase().split(/\s+/).filter(w=>vocab.includes(w)))].sort().join(' ');
    return search(terms);
  }};
}
export async function saveCandidate(pool,b,c,writeProjects=[]){
  const destination=b.destination||b.project;
  if(destination!==b.project&&!writeProjects.includes(destination))fail('Destination write grant required',403);
  if(!c.enabled||!c.external.save.enabled||!c.external.destinations.includes('arxiv'))fail('External saving disabled',403);
  return scopedTransaction(pool,b,async db=>{
    const {rows:[r]}=await db.query('SELECT entry FROM investigation_candidates WHERE account=$1 AND project=$2 AND handle=$3 AND expires>now() FOR UPDATE',[b.account,b.project,b.handle]);
    if(!r)fail('External candidate expired or unavailable',404);
    const e=r.entry,id=createHash('sha256').update(JSON.stringify([destination,e.source,e.id])).digest('hex');
    const [,native,editionText]=e.id.match(/^(.*)v(\d+)$/),edition=Number(editionText);
    const scope=[b.account,destination,e.source,native];
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(scope)]);
    const {rows:[head]}=await db.query('SELECT edition,document_id FROM investigation_publications WHERE (account,project,source,native_id)=($1,$2,$3,$4)',scope);
    await saveDocument(db,{account:b.account,title:e.title,kind:'website'},{id,url:e.url,links:[],pages:[e.title+'\n'+e.authors.join(', ')+'\n'+e.abstract]});
    await db.query("UPDATE documents SET folder_source=$3 WHERE account=$1 AND id=$2",[b.account,id,{project:destination,external:e}]);
    const current=!head||edition>=head.edition;
    if(current)await db.query(`INSERT INTO investigation_publications VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(account,project,source,native_id) DO UPDATE SET edition=excluded.edition,document_id=excluded.document_id`,[...scope,edition,id]);
    const superseded=current?head?.document_id:id;
    if(superseded&&(!current||superseded!==id))await db.query("UPDATE passage_sections SET current=false WHERE account=$1 AND kind='document' AND record=$2 AND current",[b.account,superseded]);
    return {current,record:id,project:destination,origin:'external',source:e.source,identifier:e.id,url:e.url};
  });
}
