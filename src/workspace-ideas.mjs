import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {permitsProject} from './search/account-scope.mjs'

const project=z.string().trim().min(1).max(512)
const input=z.object({
 account:project,project,action:z.enum(['list','history','save']),id:z.string().uuid().optional(),
 revision:z.number().int().min(0).max(2147483646).default(0),
 status:z.enum(['Draft','Developing','Pursued','Deferred','Abandoned']).optional(),
 body:z.string().trim().min(1).max(16000).optional(),
 passages:z.array(z.object({project,passage:z.string().regex(/^[1-9]\d{0,17}$/)})).max(100).default([])
}).strict()
const fail=(code,message)=>{throw Object.assign(Error(message),{code})}
export async function ideas(db,settings,payload){
 const parsed=input.safeParse(payload)
 if(!parsed.success)fail(400,'Check the workspace, idea and source selection.')
 const b=parsed.data,scope=[b.account,b.project]
 if(b.action==='list'){
  const {rows}=await db.query(`SELECT * FROM (SELECT DISTINCT ON(id) id,revision,status,body,passages,updated FROM workspace_ideas
    WHERE account=$1 AND project=$2 ORDER BY id,revision DESC) latest ORDER BY updated DESC`,scope)
  return {ideas:rows}
 }
 if(b.action==='history'){
  if(!b.id)fail(400,'Select an idea.')
  return {history:(await db.query('SELECT revision,body,status,updated,passages FROM workspace_ideas WHERE account=$1 AND project=$2 AND id=$3 ORDER BY revision DESC',[...scope,b.id])).rows}
 }
 if(!b.body||!b.status||Boolean(b.id)!==Boolean(b.revision))fail(400,'Provide the idea and its current revision.')
 const ids=new Map(b.passages.map(x=>[x.passage,x.project]))
 if(ids.size){
  const {rows}=await db.query('SELECT passage::text AS id,project FROM hydrated_passages WHERE account=$1 AND current AND passage=ANY($2::bigint[])',[b.account,[...ids.keys()]])
  if(rows.length!==ids.size||rows.some(r=>ids.get(r.id)!==r.project||!permitsProject(settings,b.project,r.project)))fail(409,'Linked evidence is unavailable. Review the sources first.')
 }
 const {rows}=await db.query(`INSERT INTO workspace_ideas(account,project,id,revision,body,status,passages)
 SELECT $1,$2,$3,$4::int+1,$5,$6,$7::jsonb
 WHERE $4::int=coalesce((SELECT max(revision) FROM workspace_ideas WHERE account=$1 AND project=$2 AND id=$3),0)
 ON CONFLICT DO NOTHING RETURNING id,revision`,[...scope,b.id||randomUUID(),b.revision,b.body,b.status,JSON.stringify(b.passages)])
 if(!rows.length)fail(409,'This idea changed. Reopen the latest revision before saving.')
 return rows[0]
}
