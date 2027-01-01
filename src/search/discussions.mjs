import {createHash} from 'node:crypto'
import {scopedTransaction} from './evidence.mjs'
import {permitsProject} from './account-scope.mjs'

const words=s=>new Set(s.toLowerCase().match(/[\p{L}\p{N}]{5,}/gu)?.filter(x=>!['would','could','should','about','there','these','those','please','other','which','their','using'].includes(x)))
function follows(a,b){
 if(a.project!==b.project||a.blocked||b.blocked||b.parent&&!a.ids.includes(b.parent))return false
 if(a.time&&b.time&&b.time-a.time>6*3600000)return false
 const q=b.question.trim()
 if(/^(new topic|unrelated|switching to|separately|different question)\b/i.test(q))return false
 if(/^(why|how so|what about (that|this|it)|can you explain|go on|continue|tell me more|and then|yes|no)[?.,! ]*$/i.test(q))return true
 const terms=words(a.question+' '+a.reply)
 return [...words(q)].filter(x=>terms.has(x)).length>=2
}

// Construct a deterministic partition before ranking segments by their best hit.
export function partition(exchanges){
 const parts=[]
 for(const x of exchanges){
  if(x.blocked){parts.push([]);continue}
  const last=parts.at(-1)
  if(last?.length&&last.length<5&&follows(last.at(-1),x))last.push(x)
  else parts.push([x])
 }
 return parts.filter(p=>p.length)
}

const fail=(code,message)=>{throw Object.assign(Error(message),{code})}
export function discussions(pool,b,settings){
 const {passages,mode='preview',revision}=b
 if(!Array.isArray(passages)||!passages.length||passages.length>200||
    passages.some(id=>typeof id!=='string'||!/^[1-9]\d{0,17}$/.test(id))||
    !['preview','segment','chat'].includes(mode)||mode!=='preview'&&typeof revision!=='string')fail(400,'Invalid discussion request')
 return scopedTransaction(pool,b,async db=>{
  const hits=(await db.query("SELECT passage::text AS id,record,part,project,excerpt FROM hydrated_passages WHERE account=$1 AND current AND kind='chat' AND passage=ANY($2::bigint[]) ORDER BY array_position($2::bigint[],passage)",[b.account,passages])).rows
  return reconstructSections(db,b,settings,hits)
 })
}

export async function reconstructSections(db,b,settings,hits){
  const {mode='preview',revision,passages}=b
  const byChat=new Map()
  for(const hit of hits){
   if(!permitsProject(settings,b.project,hit.project))continue
   if(!byChat.has(hit.record))byChat.set(hit.record,[])
   byChat.get(hit.record).push(hit)
  }
  const byProject=new Map(),byRecord=new Map()
  for(const [chat,[hit]] of byChat){
   if(!byProject.has(hit.project))byProject.set(hit.project,[])
   byProject.get(hit.project).push(chat)
   byRecord.set(chat,[])
  }
  for(const [project,chats] of byProject){
   await db.query("SELECT set_config('cortex.project',$1,true)",[project])
   const {rows}=await db.query(`SELECT x.chat,x.anchor,x.project,x.revision,x.turn_ids AS ids,t.parent_id AS parent,
     t.source_time AS time,left(t.body,600) AS question,left(r.body,800) AS reply
     FROM classified_chat_exchanges x JOIN turns t ON t.account=x.account AND t.id=x.chat AND t.turn=x.anchor
     LEFT JOIN turns r ON r.account=x.account AND r.id=x.chat AND r.turn=x.turn_ids[2]
     WHERE x.account=$1 AND x.chat=ANY($2::text[]) AND x.source_project=$3
     ORDER BY x.chat,t.position NULLS LAST,t.source_time NULLS LAST,t.turn`,[b.account,chats,project])
   for(const row of rows)byRecord.get(row.chat).push(row)
  }
  const segments=[]
  for(const [chat,matches] of byChat){
   const project=matches[0].project,rows=byRecord.get(chat)
   const members=new Map()
   for(const x of rows){
    x.blocked=!permitsProject(settings,b.project,x.project)
    for(const id of x.ids)members.set(id,x)
   }
   for(const part of partition(rows)){
    const selected=matches.filter(m=>part.includes(members.get(m.part)))
    if(!selected.length)continue
    const hash=createHash('sha256').update(JSON.stringify([b.account,project,chat,part.map(x=>[x.anchor,x.revision])])).digest('hex')
    const matched=members.get(selected[0].part)
    const excerpt=selected.find(x=>x.part!==matched.anchor&&members.get(x.part)===matched)?.excerpt
    const reply=excerpt&&!matched.reply?.slice(0,420).includes(excerpt.slice(0,60))?'… '+excerpt:matched.reply
    const last=part.at(-1)
    const segment={later:last!==matched?last.reply:null,revision:hash,ids:selected.map(x=>x.id),count:part.length,question:part[0].question,reply,
      followUp:matched!==part[0]?matched.question:null}
    if(mode!=='preview'){
     if(hash!==revision||selected.length!==new Set(passages).size)fail(409,'Discussion changed. Refresh results.')
     await db.query("SELECT set_config('cortex.project',$1,true)",[project])
     const visible=mode==='chat'?rows.filter(x=>!x.blocked):part
     const ids=visible.flatMap(x=>x.ids)
     const turns=(await db.query(`SELECT t.turn,t.role,t.body,coalesce((SELECT json_agg(json_build_object('name',f.name,'status',f.status) ORDER BY f.file_key)
       FROM chat_files f WHERE (f.account,f.id,f.turn)=(t.account,t.id,t.turn) AND (f.status<>'stored' OR f.sha256 IS NULL)),'[]') AS attachments
       FROM turns t WHERE t.account=$1 AND t.id=$2 AND t.turn=ANY($3)
       ORDER BY position NULLS LAST,source_time NULLS LAST,turn`,[b.account,chat,ids])).rows
     const highlights=new Map()
     for(const hit of selected){
      if(!highlights.has(hit.part))highlights.set(hit.part,[])
      highlights.get(hit.part).push(hit.id)
     }
     segment.turns=turns.map(t=>({...t,matched:highlights.get(t.turn)||[],inside:part.includes(members.get(t.turn))}))
     segment.partial=mode==='chat'&&rows.some(x=>x.blocked)
    }
    segments.push(segment)
   }
  }
  if(mode!=='preview'&&!segments.length)fail(404,'Discussion unavailable')
  return {segments}
}
