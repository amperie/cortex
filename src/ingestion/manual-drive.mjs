import pg from 'pg';
import {driveConnector,runImporter} from './drive-oauth.mjs';
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try{
  const drive=driveConnector(pool,process.env.CORTEX_DRIVE_SECRET_KEY||process.env.ADMIN_TOKEN,{
    importer:input=>runImporter(input,process.env.CORTEX_TARGET_DSN)
  });
  await drive.syncFolder(process.argv[2],process.argv[3],process.argv[4]==='--check');
}finally{await pool.end()}
