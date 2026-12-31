import {retryItems,stopRequested} from './retry-items.mjs';
import pg from 'pg';
import {githubConnector,saveRepository} from './github.mjs';

const [account,id,flag]=process.argv.slice(2),live=new pg.Pool({connectionString:process.env.DATABASE_URL});
const target=new pg.Pool({connectionString:process.env.CORTEX_TARGET_DSN});
try{
  const github=githubConnector(live,process.env.CORTEX_GITHUB_SECRET_KEY||process.env.CORTEX_DRIVE_SECRET_KEY||process.env.ADMIN_TOKEN);
  const snapshot=await github.snapshot(account,id,flag==='--check');
  console.log(JSON.stringify(flag==='--check'?snapshot:await saveRepository(target,account,id,snapshot,retryItems(),stopRequested)));
}finally{await Promise.all([live.end(),target.end()])}
