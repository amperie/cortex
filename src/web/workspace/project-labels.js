const compact=text=>text.replace(/\s+/g,' ').trim()
function short(text){
 const name=compact(text)
 return name.length<=52?name:name.slice(0,49).replace(/\s+\S*$/,'')+'…'
}
const words=s=>s.replace(/[_-]+/g,' ').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/^[a-z]/,c=>c.toUpperCase())
const pathLike=s=>/^(?:[a-z]:[\\/]|[\\/]|~[\\/])/i.test(s)
const opaque=s=>/^[a-f\d-]{20,}$/i.test(s)

function describe(id,assigned,title){
 const path=id.replaceAll('\\','/').replace(/\/+$/,'')
 const leaf=path.split('/').at(-1)
 const name=assigned&&!pathLike(assigned)&&!opaque(assigned)?assigned:null
 const date=path.match(/\/visualizations\/(\d{4})\/(\d\d)\/(\d\d)\//i)
 const session=path.match(/\/Documents\/Codex\/(\d{4}-\d\d-\d\d)\//i)
 if(date)return [name||title||'Codex visualization',date.slice(1).join('-')]
 if(session)return [name||title||(leaf.length>5&&!opaque(leaf)?words(leaf):'Codex session'),session[1]]
 if(/^(?:[a-z]:\/Users|\/home|\/Users)\/[^/]+$/i.test(path))return [name||'Home folder',leaf]
 if(!pathLike(id))return [name||id,'']
 const worktree=/\/\.codex\/worktrees\//i.test(path)
 return [name||(opaque(leaf)?title||'Project folder':words(leaf)||'Root folder'),worktree?'Worktree':'']
}

export function projectLabels(ids,catalog,account){
 const names=new Map(),titles=new Map()
 for(const c of catalog.chats){
  if(c.account!==account||c.effective!=='include')continue
  if(c.project_name&&c.project_name!==c.project)names.set(c.project,c.project_name)
  if(c.title)titles.set(c.project,titles.has(c.project)?null:c.title)
 }
 for(const p of catalog.filedProjects||[])if(p.account===account&&p.projectName)names.set(p.project,p.projectName)
 const labels=new Map(),used=new Map()
 for(const id of ids){
  const [text,hint]=describe(id,names.get(id),titles.get(id))
  const base=short(text)+(hint?' · '+hint:'')
  const key=base.toLowerCase()
  if(!used.has(key))used.set(key,[])
  used.get(key).push(id)
  labels.set(id,base)
 }
 for(const group of used.values()){
  if(group.length<2)continue
  const parents=group.map(id=>id.split(/[\\/]/).at(-2))
  const distinct=parents.every(p=>p&&!opaque(p))&&new Set(parents.map(p=>p.toLowerCase())).size===group.length
  group.forEach((id,i)=>labels.set(id,labels.get(id)+' · '+(distinct?short(words(parents[i])):'Folder '+(i+1))))
 }
 return labels
}
