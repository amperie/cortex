import {retryItems} from './retry-items.mjs';
import pg from 'pg';
import {syncMarkdown,markdownRequest} from './markdown-source.mjs';
const [device,account,root,folder,id]=process.argv.slice(2);
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
await client.connect();
try{
  await client.query('BEGIN');
  const results=[];
  await syncMarkdown(root,[{folder,id}],(action,body)=>markdownRequest(client,device,{...body,account},action.slice(9),id),r=>results.push(r),retryItems());
  await client.query(process.argv.includes('--check',7)?'ROLLBACK':'COMMIT');
  console.log(JSON.stringify(process.argv.includes('--check',7)?results.filter(r=>r.state!=='imported'):results));
}catch(error){await client.query('ROLLBACK');throw error}
finally{await client.end()}
