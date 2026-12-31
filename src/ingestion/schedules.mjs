import {isDeepStrictEqual} from 'node:util';

const minutes=new Set([15,60,720,1440,10080]);
const invalid=(message,code=400)=>{throw Object.assign(Error(message),{code})};
const unique=a=>Array.isArray(a)&&a.length<=10000&&a.every(v=>typeof v==='string'&&v.length>0&&v.length<=2048)&&new Set(a).size===a.length;

export async function scheduleInventory(pool){
  const {rows}=await pool.query("SELECT id::text,device,account,kind,folder,enabled,scheduled_scan,checked,errors,upload_errors FROM watched_folders ORDER BY account,device,folder");
  return rows.map(f=>({id:'watch:'+f.id,kind:'watched-'+f.kind,label:f.folder+' on '+f.device,account:f.account,unavailable:f.enabled?'':'Folder disabled',pending:!!f.scheduled_scan,checked:f.checked,errors:f.errors,uploadErrors:f.upload_errors}));
}

export async function saveSchedule(pool,b,catalog,accounts){
  if(typeof b.account!=='string'||typeof b.enabled!=='boolean'||!minutes.has(b.minutes)||typeof b.allChats!=='boolean'||!unique(b.groups)||!Array.isArray(b.sources)||b.sources.length>5000||!Number.isSafeInteger(b.revision))invalid('Check the workspace, frequency and sources.');
  const db=await pool.connect();
  try{
    await db.query('BEGIN');
    const prior=(await db.query('SELECT revision,selection,enabled,minutes FROM ingest_schedules WHERE account=$1 FOR UPDATE',[b.account])).rows[0];
    if(!prior&&!accounts.includes(b.account))invalid('Unknown workspace.');
    if(Number(prior?.revision||0)!==b.revision)invalid('This schedule changed. Reload before saving.',409);
    const available=new Map(catalog.filter(s=>s.account===b.account).map(s=>[s.id,s]));
    const kinds=new Set([...available.values()].map(s=>s.kind));
    if(b.groups.some(k=>!kinds.has(k)&&!prior?.selection.groups.includes(k)))invalid('Unknown source group.');
    const seen=new Set(),sources=[];
    for(const choice of b.sources){
      if(!choice||seen.has(choice.id))invalid('Duplicate or invalid source.');
      seen.add(choice.id);
      const source=available.get(choice.id);
      if(!source){
        const saved=prior?.selection.sources.find(s=>s.id===choice.id);
        if(!saved)invalid('Source is outside this workspace.');
        sources.push(saved);continue;
      }
      const item={id:source.id,kind:source.kind};
      if(choice.chatIds!==undefined){
        if(!source.chats||!unique(choice.chatIds)||!choice.chatIds.length)invalid('Select chats or choose all.');
        const known=new Set([...source.chats.map(c=>c.id),...(prior?.selection.sources.find(s=>s.id===choice.id)?.chatIds||[])]);
        if(choice.chatIds.some(id=>!known.has(id)))invalid('Unknown chat selection.');
        item.chatIds=choice.chatIds;
      }
      if(choice.filter){
        if(!source.filter||typeof choice.filter!=='string'||choice.filter.length>512)invalid('Invalid source filter.');
        item.filter=choice.filter.trim();
      }
      if(choice.folders!==undefined){
        if(source.kind!=='w11-drive'||!unique(choice.folders)||!choice.folders.length||choice.folders.length>500||choice.folders.some(p=>/[\\:\x00]/.test(p)||p.split('/').some(s=>!s||s==='.'||s==='..')))invalid('Choose valid Drive folders.');
        item.folders=choice.folders;
      }
      sources.push(item);
    }
    if(b.enabled&&!b.allChats&&!b.groups.length&&!sources.length)invalid('Choose all chats or at least one source.');
    const selection={allChats:b.allChats,groups:b.groups,sources};
    if(prior?.enabled===b.enabled&&prior.minutes===b.minutes&&isDeepStrictEqual(prior.selection,selection)){
      await db.query('COMMIT');return {saved:true};
    }
    const {rowCount}=await db.query(`INSERT INTO ingest_schedules(account,enabled,minutes,selection,next_run)
      VALUES($1,$2,$3,$4,CASE WHEN $2 THEN now() END)
      ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled,minutes=excluded.minutes,selection=excluded.selection,
      revision=ingest_schedules.revision+1,next_run=excluded.next_run WHERE ingest_schedules.revision=$5`,
      [b.account,b.enabled,b.minutes,selection,b.revision]);
    if(!rowCount)invalid('This schedule changed. Reload before saving.',409);
    await db.query('UPDATE watched_folders SET scheduled_scan=NULL WHERE account=$1 AND scheduled_scan IS NOT NULL',[b.account]);
    await db.query('COMMIT');
    return {saved:true};
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
