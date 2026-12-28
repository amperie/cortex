import pg from 'pg';
import {log} from './logging.mjs';
import {embedQuery} from './passage-search.mjs';
import {pathToFileURL} from 'node:url';

export async function indexEmbeddings(pool,account,project,model,embed=embedQuery){
  if(!account||!project||!model)throw Error('Supply an account, project and pinned embedding revision');
  const db=await pool.connect(),lock=JSON.stringify(['embed',account,project,model]);
  let indexed=0,cursor='0';
  try{
    if(!(await db.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS acquired',[lock])).rows[0].acquired)return {busy:true};
    for(;;){
      const {rows}=await db.query(`SELECT p.passage,p.excerpt FROM hydrated_passages p
        WHERE p.account=$1 AND p.project=$2 AND p.current AND p.passage>$4 AND p.excerpt ~ '[^[:space:]]' AND NOT EXISTS(SELECT FROM passage_embeddings e
        WHERE e.passage=p.passage AND e.model=$3) ORDER BY p.passage LIMIT 32`,[account,project,model,cursor]);
      if(!rows.length){log.info('embeddings.indexed',{indexed});return {indexed};}
      cursor=rows.at(-1).passage;
      for(const p of rows){
        const value=await embed(p.excerpt);
        if(value?.model!==model || value.values?.length!==384 || !value.values.every(Number.isFinite))throw Error('Embedding revision or vector unavailable');
        const {rowCount}=await db.query(`INSERT INTO passage_embeddings(passage,model,embedding)
          SELECT passage,$4,$5::vector FROM hydrated_passages WHERE account=$1 AND project=$2 AND passage=$3 AND current
          ON CONFLICT DO NOTHING`,[account,project,p.passage,model,JSON.stringify(value.values)]);
        indexed+=rowCount;
      }
    }
  }finally{try{await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]);}finally{db.release();}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
  try{console.log(await indexEmbeddings(pool,...process.argv.slice(2)));}finally{await pool.end();}
}
