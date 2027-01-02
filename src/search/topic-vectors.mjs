import {hash,unit,independent,discover} from './topic-clusters.mjs';
import {embedQuery} from './passage-search.mjs';
import {log} from '../logging.mjs';

async function encoder(path,body){
  const url=new URL(process.env.CORTEX_EMBED_URL);
  if(!['127.0.0.1','[::1]'].includes(url.hostname)||url.protocol!=='http:')throw Error('Local encoder required');
  if(path)url.pathname=path;
  const res=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
    headers:{'content-type':path?'application/octet-stream':'application/json'},body});
  if(!res.ok)return null;
  return res.json();
}

export async function encodeItems(db,workspace,model,items,embed){
  const pending=new Map(),start=performance.now();
  for(const m of items)if(!m.vector){
    const key=hash([model,m.text]);
    if(!pending.has(key))pending.set(key,[]);
    pending.get(key).push(m);
  }
  const assign=(key,v)=>{
    if(v?.length!==384||!(v=unit(v)))throw Error('Invalid embedding');
    for(const m of pending.get(key))m.vector=v;
    pending.delete(key);
  };
  if(!pending.size)return;
  const {rows}=await db.query('SELECT input_key,embedding FROM topic_vectors WHERE workspace_key=$1 AND input_key=ANY($2)',[workspace,[...pending.keys()]]);
  for(const r of rows)assign(r.input_key,r.embedding);
  const keys=[...pending.keys()];
  for(let i=0;i<keys.length;i+=64){
    const batch=keys.slice(i,i+64),texts=batch.map(k=>pending.get(k)[0].text);
    try{
      let vectors;
      if(embed===embedQuery&&texts.length>1){
        const data=await encoder(null,JSON.stringify({texts}));
        if(data?.model===model&&Array.isArray(data.values?.[0])&&data.values.length===texts.length)vectors=data.values;
        else if(data&&Array.isArray(data.values?.[0]))throw Error('Wrong revision or count');
      }
      if(!vectors){
        vectors=[];
        for(const text of texts){
          const result=await embed(text);
          if(result?.model!==model)throw Error('Wrong revision');
          vectors.push(result.values);
        }
      }
      batch.forEach((key,j)=>assign(key,vectors[j]));
      await db.query(`INSERT INTO topic_vectors SELECT $1,k,v FROM jsonb_to_recordset($2) AS t(k text,v double precision[])
        ON CONFLICT DO NOTHING`,[workspace,JSON.stringify(batch.map((k,j)=>({k,v:vectors[j]})))]);
    }catch{
      throw Object.assign(Error('The pinned local encoder is unavailable; retry discovery.'),{code:503});
    }
  }
  log.info('topics.encoded',{cached:rows.length,encoded:keys.length,ms:Math.round(performance.now()-start)});
}

export async function accelerated(items,threshold){
  if(items.length<=512||items.length>16384||!process.env.CORTEX_EMBED_URL)return discover(items,threshold);
  const sorted=items.toSorted((a,b)=>a.id.localeCompare(b.id)),start=performance.now();
  try{
    const data=new Float64Array(1+384*items.length);
    data[0]=threshold;
    sorted.forEach((m,i)=>data.set(m.vector,1+i*384));
    const result=await encoder('/cluster',data);
    const buckets=[];
    if(result?.owners?.length!==items.length)throw Error();
    result.owners.forEach((k,i)=>{
      if(!Number.isInteger(k)||k<0||k>buckets.length)throw Error();
      (buckets[k]??=[]).push(sorted[i]);
    });
    log.info('topics.matrix',{items:items.length,ms:Math.round(performance.now()-start)});
    return buckets.filter(independent).sort((a,b)=>b.length-a.length);
  }catch{
    log.warn('topics.matrix_unavailable');
    return discover(items,threshold);
  }
}
