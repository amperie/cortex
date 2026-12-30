import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import pg from 'pg';
import {scopedTransaction} from '../../src/search/evidence.mjs';
import {migrate} from '../../src/migrate.mjs';
import {saveDocument} from '../../src/ingestion/knowledge.mjs';

const cutoff='2026-12-16T00:00:00Z';
const scopes={'NURESA':'50f6ce0c6a140ca6029a5967619ff2292d956d2a','QC/qc':'0377e968191b257299cc6e011366cfab08410576','NeuralSignalResearcher':'70daa679a71737d0731d21b29163849532daebd5'};
export async function seed(db,account){
  if((await db.query("select to_regclass('chats') x")).rows[0].x)throw Error('Use an empty disposable database');
  await migrate(db);
  const manifest=[];
  for(const [project,revision] of Object.entries(scopes)){
    const git=(...args)=>execFileSync('git',['-C',join(process.env.CONNECTION_REPOS,project),...args],{encoding:'utf8',maxBuffer:10000000,windowsHide:true});
    if(new Date(git('show','-s','--format=%cI',revision).trim())>=new Date(cutoff))throw Error('Revision too recent');
    for(const path of git('ls-tree','-r','--name-only',revision).split('\n').filter(s=>/\.(md|csv)$/i.test(s)&&!/(?:^|\/)(?:vendor|node_modules|\.github)\//.test(s))){
      const text=git('show',revision+':'+path);if(!text.trim()||text.length>400000)continue;
      const id=project+'/'+path;
      await saveDocument(db,{account,title:path,kind:'markdown'},{id,url:null,links:[],pages:[text]});
      await db.query("UPDATE documents SET folder_source=jsonb_build_object('project',$3::text) WHERE account=$1 AND id=$2",[account,id,project]);
      if(text.startsWith('benchmark,commitment_pct,overlay_pct,base_pct,math_sft_pct')){
        await scopedTransaction(db,{account,project},async conn=>{
          for(const line of text.trim().split(/\r?\n/).slice(1)){
            const [benchmark,commit,overlay,base,sft]=line.split(',');if(!benchmark||![commit,overlay,base,sft].every(x=>x?.trim()&&Number.isFinite(Number(x))))continue;
            const native=id+'#'+benchmark+'-'+commit;
            const payload={kind:'metric',title:benchmark+' '+commit+' percent commitment',unit:'percent',population:benchmark,metrics:{overlay_pct:Number(overlay),base_pct:Number(base),math_sft_pct:Number(sft)},params:{commitment_pct:Number(commit)},source_file:id};
            const args=[account,project,'git-csv',native];
            await conn.query('INSERT INTO source_records(account,project,source,native_id) VALUES($1,$2,$3,$4)',args);
            const {rows:[v]}=await conn.query('INSERT INTO source_versions(account,project,source,native_id,content_hash,payload) VALUES($1,$2,$3,$4,$5,$6) RETURNING version',[...args,createHash('sha256').update(line).digest('hex'),payload]);
            await conn.query('UPDATE source_records SET current_version=$5 WHERE (account,project,source,native_id)=($1,$2,$3,$4)',[...args,v.version]);
            await conn.query('INSERT INTO source_changes(account,project,version) VALUES($1,$2,$3)',[account,project,v.version]);
          }
        });
      }
      manifest.push({project,id,revision,type:path.endsWith('.csv')?'measurement table':'Git document'});
    }
  }
  const remote=new pg.Pool({connectionString:process.env.CONNECTION_ARCHIVE_DSN,options:'-c default_transaction_read_only=on'});
  try{
    const docs=(await remote.query("SELECT id,title,pages FROM documents WHERE account='codex-w11' AND title ILIKE '%.pdf'")).rows;
    for(const d of docs){
      const m=d.pages[0]?.match(/arxiv:\s*\d{4}\.\d{4,5}v\d+[^\n]{0,90}\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2})/i);
      if(!m||!(new Date(m[1]+' UTC')<new Date(cutoff)))continue;
      await saveDocument(db,{account,title:d.title,kind:'pdf'},{id:d.title,url:null,links:[],pages:d.pages});
      manifest.push({id:d.title,project:'Unassigned',type:'Reading List paper',publication:m[1]});
    }
  }finally{await remote.end()}
  return manifest;
}
