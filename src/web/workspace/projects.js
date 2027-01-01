import {discussionList} from './discussions.js'
import {block,btn,date,dialog,el,h,label,link,note,panel,row,stack} from './ui.js'
import {result} from './search.js'

function brief(v,items){
 const text=el('textarea',{rows:16,value:[
  '# '+v.project,v.task,...items.map(x=>v.title(x)+' · '+date(x.event_time)+' · passage '+x.passage+'\n'+x.excerpt)
 ].filter(Boolean).join('\n\n')})
 const download=link('Download Markdown','#')
 download.download='project-brief.md'
 download.onclick=()=>{
  const url=URL.createObjectURL(new Blob([text.value],{type:'text/markdown'}))
  download.href=url
  setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
 dialog('Prepare context',note('Edit before sharing. This downloads a local file. No agent receives it automatically.'),label('Project brief',text),download)
}

export async function projects(v){
 const section=v.cache.projectView||'Activity'
 const controls=block('tabs',...['Activity','Decisions','Open questions','Knowledge'].map(n=>btn(n,()=>{v.cache.projectView=n;v.render()},n===section?'active':'')))
 const list=stack(note('Reading project evidence…'))
 const side=panel(h('Resume work'),note('This view shows the working project. Search scope applies to discovery.'),
  btn('Edit task',()=>document.querySelector('#context').click()),link('Explore related work →','#explore'))
 v.main.append(block('split',panel(block('toolbar',h(new Map(v.projectOptions).get(v.project)||v.project,1),controls),list),side))
 const data=await v.evidence('passages',{strategy:'timeline',project_filter:v.project,order:'newest',limit:50,workspaceLabels:true})
 const passages=data.hits.filter(x=>x.passage)
 const choices=passages.filter(x=>v.selected.has(x.passage))
 side.append(note(choices.length?'Using selected material from this page.':'Brief includes the five most recent passage previews.'),btn('Prepare context',()=>brief(v,choices.length?choices:passages.slice(0,5)),'primary'))
 list.replaceChildren(note(data.hits.length+' recent source event'+(data.hits.length===1?'':'s')+(data.next?' · More available in Explore':'')))
 if(section==='Open questions')list.append(note('Question marks identify candidates. Check later replies before treating a question as unresolved.'))
 if(section==='Decisions')list.append(note('Inferred candidates only. Verify the original wording before relying on a decision.'))
 const visible=data.hits.filter(x=>section==='Decisions'?x.labels?.includes('Decisions'):section==='Open questions'?x.excerpt?.includes('?'):true)
 if(!visible.length)list.append(note('No matching material in recent activity.'))
 list.append(discussionList(v,visible,x=>{
  const item=stack()
  if(section==='Activity')item.append(note(date(x.event_time)+' · '+(x.time_basis||'unknown').replaceAll('_',' ')))
  if(section==='Knowledge')item.append(note(x.labels?.join(' · ')||'Unclassified'))
  item.append(x.passage?result(v,x):block('line',h(x.excerpt||x.record,3),note(x.kind||'Structured record')))
  return item
 }))
}
