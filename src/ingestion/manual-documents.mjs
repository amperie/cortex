import {retryItems,stopRequested} from './retry-items.mjs';
import pg from 'pg';
import '../config.mjs';
import {importDocument} from './document-import.mjs';
import {prepareDocument} from './knowledge.mjs';
import {readOriginal} from './file-store.mjs';
const [account,kind,filter]=process.argv.slice(2);
const source=new pg.Pool({connectionString:process.env.DATABASE_URL});
const reader=await source.connect();
const target=new pg.Pool({connectionString:process.env.CORTEX_TARGET_DSN});
try{
  const keys=retryItems();
  const results=[],checking=process.argv.includes('--check',5);
  await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  let after='';
  batches:for(;;){
    const {rows}=await reader.query("SELECT id FROM documents WHERE account=$1 AND kind=$2 AND import_enabled AND id>$3 AND ($5::text[] IS NULL OR id=ANY($5)) AND strpos(lower(title),lower($4))>0 ORDER BY id LIMIT 50",[account,kind,after,filter,keys]);
    if(!rows.length)break;
    for(const {id} of rows){
      if(stopRequested())break batches;
      after=id;
      let label=id;
      try{
        const {rows:[d]}=await source.query("SELECT content_date,date_basis,first_seen,title,url,links,pages->>0 AS text,original_sha256 FROM documents WHERE account=$1 AND id=$2 AND import_enabled",[account,id]);
        if(!d){results.push({state:'skipped',item:id,key:id,reason:'Document no longer available'});continue}
        label=d.title+' ('+id+')';
        const input={account,kind,title:d.title,url:d.url,links:d.links,text:d.text,content_date:d.content_date??d.first_seen?.toISOString(),date_basis:d.date_basis??'first_seen'};
        if(kind==='pdf'){
          const {rows:[blob]}=await source.query('SELECT b.bytes,b.object_id,b.sha256,k.bucket,k.version FROM attachment_blobs b LEFT JOIN file_objects k ON k.id=b.object_id WHERE b.account=$1 AND b.sha256=$2',[account,d.original_sha256]);
          if(!blob)throw Error('Archived PDF original unavailable');
          input.base64=(await readOriginal(blob)).toString('base64');
        }
        if(checking)await prepareDocument(input);
        else {const receipt=await importDocument(target,input);results.push({state:receipt.skipped?'skipped':'imported',item:label,key:id,reason:receipt.skipped||''})}
      }catch(e){results.push({state:'failed',item:label,key:id,reason:e.message})}
    }
  }
  console.log(JSON.stringify(results));
}finally{reader.release(true);await Promise.all([source.end(),target.end()])}
