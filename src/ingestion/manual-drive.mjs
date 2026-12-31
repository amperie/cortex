import {retryItems} from './retry-items.mjs';
import pg from 'pg';
import {driveConnector,runImporter} from './drive-oauth.mjs';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try{
  const drive=driveConnector(pool,process.env.CORTEX_DRIVE_SECRET_KEY||process.env.ADMIN_TOKEN,{
    importer:input=>runImporter({...input,manual_report:true,manual_keys:retryItems()},process.env.CORTEX_TARGET_DSN)
  });
  const result=await drive.syncFolder(process.argv[2],process.argv[3],process.argv[4]==='--check');
  if(result)console.log(JSON.stringify(result));
}finally{await pool.end()}
