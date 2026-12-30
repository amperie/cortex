import pg from 'pg';
import {log} from './logging.mjs';
import {embedQuery} from './search/passage-search.mjs';
import {pathToFileURL} from 'node:url';

export async function indexEmbeddings(pool,account,project,model,embed=embedQuery,wait=false){
  if(!account||!project||!model)throw Error('Supply an account, project and pinned embedding revision');
  const db=await pool.connect(),lock=JSON.stringify(['embed',account,project,model]);
  let indexed=0,cursor='0';
  try{
    if(wait)await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[lock]);
    else if(!(await db.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired',[lock])).rows[0].acquired)return {busy:true};
    for(;;){
      const {rows:page}=await db.query(`SELECT p.passage FROM hydrated_passages p
        WHERE p.account=$1 AND p.project=$2 AND p.current AND p.passage>$4 AND NOT EXISTS(SELECT FROM passage_embeddings e
        WHERE e.passage=p.passage AND e.model=$3) ORDER BY p.passage LIMIT 64`,[account,project,model,cursor]);
      if(!page.length){log.info('embeddings.indexed',{indexed});return {indexed};}
      cursor=page.at(-1).passage;
      const {rows}=await db.query('SELECT passage,excerpt FROM hydrated_passages WHERE account=$1 AND project=$2 AND current AND passage=ANY($3::bigint[])',
        [account,project,page.map(r=>r.passage)]);
      const passages=[],vectors=[];
      for(const p of rows){
        if(!p.excerpt?.trim())continue;
        const value=await embed(p.excerpt);
        if(value?.model!==model || value.values?.length!==384 || !value.values.every(Number.isFinite))throw Error('Embedding revision or vector unavailable');
        passages.push(p.passage);vectors.push(JSON.stringify(value.values));
      }
      if(passages.length)indexed+=(await db.query(`INSERT INTO passage_embeddings(passage,model,embedding)
        SELECT p.passage,$5,v.embedding::vector FROM unnest($3::bigint[],$4::text[]) AS v(passage,embedding)
        JOIN hydrated_passages p USING(passage) WHERE p.account=$1 AND p.project=$2 AND p.current ON CONFLICT DO NOTHING`,
        [account,project,passages,vectors,model])).rowCount;
    }
  }finally{try{await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]);}finally{db.release();}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
  try{console.log(await indexEmbeddings(pool,...process.argv.slice(2)));}finally{await pool.end();}
}
