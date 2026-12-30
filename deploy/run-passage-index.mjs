import '../src/config.mjs';
import pg from 'pg';
import {indexEmbeddings} from '../src/index-embeddings.mjs';

const {DATABASE_URL,CORTEX_EMBED_REVISION}=process.env;
if(!DATABASE_URL || !CORTEX_EMBED_REVISION)throw Error('Set DATABASE_URL and CORTEX_EMBED_REVISION');
const pool=new pg.Pool({connectionString:DATABASE_URL});
try{
  const {rows}=await pool.query(`SELECT DISTINCT account,project FROM chats WHERE NOT erased AND project IS NOT NULL
    UNION SELECT DISTINCT account,coalesce(folder_source->>'project','Unassigned') FROM documents
    UNION SELECT account,project FROM source_import_settings`);
  let indexed=0;
  for(const {account,project} of rows){
    const result=await indexEmbeddings(pool,account,project,CORTEX_EMBED_REVISION,undefined,true);
    indexed+=result.indexed??0;
  }
  console.log(JSON.stringify({scopes:rows.length,indexed}));
}finally{await pool.end();}
