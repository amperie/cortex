import pg from 'pg';
import {pathToFileURL} from 'node:url';
import {config,catalog} from '../src/config.mjs';
import {databaseUrl,ingestName} from '../src/maintenance/ingest-databases.mjs';
import {migrate} from '../src/migrate.mjs';
import {classifyNextExchange} from '../src/ingestion/chat-exchanges.mjs';

// Explicit saved-bank maintenance. Coordinate with delete-ingest and avoid reviving deleted banks.
export async function backfillSaved(control,base,name,limit=100){
  if(!ingestName.test(name)||!Number.isSafeInteger(limit)||limit<1)throw Error('Supply a registered saved ingest name and positive work limit');
  const guard=await control.connect();let target;
  try{
    await guard.query('SELECT pg_advisory_lock(hashtextextended($1,0))',['delete:'+name]);
    const {rows:[run]}=await guard.query("SELECT started::text FROM ingest_runs WHERE name=$1 AND status='ready' AND name<>current_database()",[name]);
    if(!run)throw Error('Saved ingest must exist and be ready');
    target=new pg.Pool({connectionString:databaseUrl(base,name),max:4});
    await migrate(target);
    const options={control,bank:name+':'+run.started},models=catalog(config);
    if(!models.tasks?.chat_summary||!process.env.CORTEX_LEASED_CHAT_URL)throw Error('Configure the local chat model and leased endpoint for classification');
    let steps=0;
    while(steps<limit && await classifyNextExchange(target,models,config.accounts,undefined,options))steps++;
    const counts=(await target.query('SELECT processing_status,count(*)::int AS exchanges FROM classified_chat_exchanges GROUP BY processing_status ORDER BY processing_status')).rows;
    return {steps,counts};
  }finally{
    try{if(target)await target.end();await guard.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['delete:'+name])}
    finally{guard.release()}
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const base=process.env.DATABASE_URL;
  if(!base)throw Error('DATABASE_URL required');
  const control=new pg.Pool({connectionString:base});
  try{console.log(JSON.stringify(await backfillSaved(control,base,process.argv[2],Number(process.argv[3]??100))))}
  finally{await control.end()}
}
