import pg from 'pg';
import '../config.mjs';
import {importDocument} from './document-import.mjs';
import {prepareDocument} from './knowledge.mjs';
import {readOriginal} from './file-store.mjs';
const [account,kind,filter]=process.argv.slice(2);
const source=new pg.Pool({connectionString:process.env.DATABASE_URL});
const target=new pg.Pool({connectionString:process.env.CORTEX_TARGET_DSN});
try{
  let after='';
  for(;;){
    const {rows}=await source.query("SELECT id FROM documents WHERE account=$1 AND kind=$2 AND import_enabled AND id>$3 AND strpos(lower(title),lower($4))>0 ORDER BY id LIMIT 50",[account,kind,after,filter]);
    if(!rows.length)break;
    for(const {id} of rows){
      after=id;
      const {rows:[d]}=await source.query("SELECT content_date,date_basis,first_seen,title,url,links,pages->>0 AS text,original_sha256 FROM documents WHERE account=$1 AND id=$2 AND import_enabled",[account,id]);
      if(!d)continue;
      const input={account,kind,title:d.title,url:d.url,links:d.links,text:d.text,content_date:d.content_date??d.first_seen?.toISOString(),date_basis:d.date_basis??'first_seen'};
      if(kind==='pdf'){
        const {rows:[blob]}=await source.query('SELECT b.bytes,b.object_id,b.sha256,k.bucket,k.version FROM attachment_blobs b LEFT JOIN file_objects k ON k.id=b.object_id WHERE b.account=$1 AND b.sha256=$2',[account,d.original_sha256]);
        if(!blob)throw Error('Archived PDF original unavailable');
        input.base64=(await readOriginal(blob)).toString('base64');
      }
      if(process.argv.includes('--check',5))await prepareDocument(input);
      else await importDocument(target,input);
    }
  }
}finally{await Promise.all([source.end(),target.end()])}
