import {readFile} from 'node:fs/promises'
import {z} from 'zod'

const report=z.object({
 checked:z.number().int().positive(),
 containers:z.array(z.object({
  stack:z.enum(['app','hindsight']),
  service:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  state:z.enum(['running','starting','healthy','unhealthy','restarting','created','paused','removing','dead','exited','missing','multiple','unavailable'])
 })).min(1).max(100)
})

export async function containerStatus(dir){
 const unavailable={status:'unavailable',containers:[]}
 if(!dir)return unavailable
 try{
  const data=report.parse(JSON.parse(await readFile(dir+'/containers.json','utf8')))
  const age=Date.now()-data.checked
  if(age<0||age>60000)return {status:'stale',checked:data.checked,containers:[]}
  return {status:'current',...data}
 }catch{return unavailable}
}
