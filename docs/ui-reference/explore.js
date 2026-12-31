// Fictional records for the Explore design review.
const views=['Relevant','Topics','Library','Timeline','Connections','Hierarchy']
const library=[...records,
 ['Quorum','Repository file','21 Dec','Reject writes from a former owner','Before publishing a result, compare the worker token with the current lease. Reject a stale token.','The check needs to happen at the point where the result is written.'],
 ['Researcher','Conversation','02 Dec','Why did the batch run twice?','A scheduled retry arrived while the first import was still processing its final items.','Check the start times before treating a second run as a retry.'],
 ['Quorum','Document','09 Dec','Worker handoff protocol','A missed heartbeat starts a grace period. Reassign the task only when that period expires.','The grace period delays recovery when a worker has actually failed.'],
 ['Researcher','Experiment','24 Dec','Interrupted import drill','We stopped the importer halfway through a batch. The restart read the checkpoint and finished the remaining items.','This run tested interruption, not two simultaneous writers.'],
 ['Cortex','Conversation','28 Dec','What counts as the same source?','Two paths can refer to the same document. Should the import key use the path or the source identifier?','Define identity before deduplicating.']]
const subjects=[
 ['Job ownership','Who can start a job and commit its results?',[0,1,4,5,6,3]],
 ['Recovery and retries','What happens when work is interrupted?',[1,2,5,6,7]],
 ['Import integrity','How do we avoid duplicate or missing data?',[2,5,7,3,8]],
 ['Worker leases','When can another worker safely take over?',[1,4,6]]]
const pairs=[
 [0,4,'Start versus finish','Complementary safeguards','A claim controls who starts. A token check controls who can finish.','Could a worker that lost its claim still commit an import?'],
 [6,1,'Handoff versus late writes','Potential conflict','The protocol permits reassignment after a grace period. The conversation describes the previous worker finishing after reassignment.','Check whether the protocol version and the incident used the same timeout.'],
 [2,7,'Checkpoint recovery','Follow-up experiment','The drill exercises the restart behavior described in the earlier note. Neither source establishes safety under concurrent writes.','Try the same batch with two workers.'],
 [3,8,'Source identity','Open dependency','Handling overlapping requests depends on whether two paths identify the same document.','Which identifier survives a rename?']]
let topicIndex=0,folder='All projects',descending=true,pairIndex=0
const byDate=i=>Number.parseInt(library[i][2])+(library[i][2].endsWith('Nov')?0:30)
const visible=()=>library.flatMap(([name],i)=>scope==='All memory'||(scope==='Current project')===project.toLowerCase().includes(name.toLowerCase())?[i]:[])
const inScope=ids=>ids.filter(i=>visible().includes(i))
const refPin=i=>i<records.length?cite(i):pin('r'+i,library[i][3],library[i].slice(0,3).join(' · '),library[i][4])
const sourceLink=i=>action(library[i][3],'readSource('+i+')','sourceLink')
const subhead=(title,desc)=>'<div class="intro"><h1>'+title+'</h1><p>'+desc+'</p></div>'
const none='<p class="empty">No matching material in this scope. Change “Search in” to browse other projects.</p>'
function readSource(i){
 const [name,type,date,title,text,note]=library[i]
 const el=$('#original')
 el.innerHTML='<div class=row><span class=label>Source excerpt</span>'+action('Close ×',"document.querySelector('#original').close()",'tool end')+'</div><h1>'+title+'</h1><small>'+name+' · '+type+' · '+date+'</small><p class=quote>'+text+'</p>'+refPin(i)+'<hr><h3>Interpretation</h3><p>'+note+'</p>'+pin('note'+i,title,'Interpretation · '+name,note)
 el.showModal()
}
function relevant(){
 const plan=[
 [0,'Prevent a second start','Give competing imports a single job key.','Researcher claimed a job before work began. Cortex would need a stable identity for each source.'],
 [1,'Watch for late writes','A timeout can leave the original worker running.','Quorum saw a late finish after reassignment. A timeout by itself cannot guarantee a single writer.'],
 [2,'Recover interrupted work','Track completed items separately from job ownership.','Researcher used checkpoints for retries. They solve a different problem from simultaneous requests.'],
 [8,'Resolve the identity question','Decide how to identify a source across paths.','A path alone may be ambiguous. Check the source identifier before combining work.']]
 const items=plan.filter(([i])=>visible().includes(i))
 return subhead('Relevant to my work','Suggested approaches for the example ingestion task. Open a source to check the analogy.')+
 '<div class="split"><div class=panel>'+(items.map(([i,label,title,reason],j)=>'<section class="recommend"><span class=step>0'+(j+1)+'</span><div><small>'+label+' · '+library[i][0]+'</small><h2>'+title+'</h2><p>'+reason+'</p><div class=row>'+sourceLink(i)+pin('tip'+i,title,'Suggestion · '+library[i][3],reason)+'</div></div></section>').join('')||none)+'</div>'+
 '<aside class="panel prompt"><div class=label>Current task</div><h2>'+safe(project||'Personal workspace')+'</h2><p>'+safe(task||'Describe a task to guide discovery.')+'</p>'+action('Edit task','openWorking()')+'<hr><h3>Check the assumption</h3><p>What happens if the first worker finishes after a second one takes over?</p>'+go('connections','Compare the evidence →')+'</aside></div>'
}
function topics(){
 const counts=subjects.map(s=>inScope(s[2]).length)
 if(!counts[topicIndex])topicIndex=counts.findIndex(Boolean)
 if(topicIndex<0)return none
 const [title,desc,matches]=subjects[topicIndex],ids=inScope(matches)
 return subhead('Topics','Browse themes across projects. An excerpt can belong to more than one topic.')+
 '<div class="topicLayout panel"><aside><div class=label>Topics · excerpts</div>'+subjects.map(([name],i)=>counts[i]?action('<span>'+name+'</span><b>'+counts[i]+'</b><i style="width:'+counts[i]*100/Math.max(...counts)+'%"></i>','topicIndex='+i+';render()','topicBtn '+(topicIndex===i?'active':'')):'').join('')+'</aside><section><div class=label>Selected topic</div><h2>'+title+'</h2><p>'+desc+'</p>'+pin('theme'+topicIndex,title,'Topic',desc)+
 [...new Set(ids.map(i=>library[i][0]))].map(name=>'<h3 class=groupTitle>'+name+'</h3>'+ids.filter(i=>library[i][0]===name).map(i=>'<div class="row line">'+sourceLink(i)+'<small class=end>'+library[i][1]+'</small></div>').join('')).join('')+'</section></div>'
}
function inventory(){
 const folders=['All projects',...new Set(visible().map(i=>library[i][0]))]
 if(!folders.includes(folder))folder=folders[0]
 const ids=visible().filter(i=>folder===folders[0]||library[i][0]===folder).sort((a,b)=>(byDate(b)-byDate(a))*(descending?1:-1))
 return subhead('Library','Browse original material by project, source and date.')+
 '<div class="row shelf">'+folders.map(name=>action(name,"folder='"+name+"';render()",folder===name?'tool active':'tool')).join('')+'<small class=end>'+ids.length+' records</small></div>'+
 '<div class=panel><div class="fileRow label"><span>Title</span><span>Project</span><span>Source type</span>'+action('Date '+(descending?'↓':'↑'),'descending=!descending;render()')+'<span>Context</span></div>'+
 (ids.map(i=>'<div class=fileRow>'+sourceLink(i)+'<span>'+library[i][0]+'</span><small>'+library[i][1]+'</small><small>'+library[i][2]+'</small>'+refPin(i)+'</div>').join('')||none)+'</div>'
}
function timeline(){
 const ids=visible().sort((a,b)=>(byDate(a)-byDate(b))*(descending?-1:1))
 const events=['Start policy documented','Late worker reported','Retry method recorded','Overlap question raised','Write check proposed','Duplicate batch reported','Handoff policy drafted','Recovery tested','Identity question raised']
 return subhead('Timeline','Follow the work by source date, independent of when Cortex imported it.')+
 '<div class="row shelf"><b>November – December</b>'+action(descending?'Newest first ↓':'Oldest first ↑','descending=!descending;render()','tool end')+'</div><div class="chronology">'+
 (ids.map(i=>'<div class=event><b>'+library[i][2]+'</b><section><small>'+library[i][0]+' · '+events[i]+'</small><h2>'+sourceLink(i)+'</h2><p>'+library[i][4]+'</p>'+refPin(i)+'</section></div>').join('')||none)+'</div>'
}
function compareLinks(){
 const choices=pairs.flatMap(([a,b],i)=>inScope([a,b]).length===2?[i]:[])
 if(!choices.includes(pairIndex))pairIndex=choices[0]
 if(pairIndex===undefined)return subhead('Connections','Compare two sources and check how they relate.')+none
 const [a,b,title,kind,reason,question]=pairs[pairIndex]
 return subhead('Connections','Compare the source passages before relying on a suggested relationship.')+
 '<div class="row shelf">'+choices.map(i=>action(pairs[i][2],'pairIndex='+i+';render()',i===pairIndex?'tool active':'tool')).join('')+'</div>'+
 '<div class=pair>'+[a,b].map(i=>'<section class=panel><div class=label>'+library[i][0]+' · '+library[i][2]+'</div><h2>'+sourceLink(i)+'</h2><p class=quote>'+library[i][4]+'</p>'+refPin(i)+'</section>').join('<div class=bridge>↔</div>')+'</div>'+
 '<section class="panel reasoning"><div class=label>Suggested · '+kind+'</div><h2>'+reason+'</h2><p>'+question+'</p><div class=row>'+pin('pair'+pairIndex,title,'Suggested connection · '+library[a][3]+' / '+library[b][3],reason)+action('Add both excerpts','addPair('+a+','+b+')','primary end')+'</div></section>'
}
function explore(){
 const tabs=views.map(v=>go(v,v,v===mode?'active':'')).join('')
 const body=mode==='Hierarchy'?subhead('Hierarchy','Move up to a parent or down into a branch. The excerpt count follows your search scope.')+hierarchy():[relevant,topics,inventory,timeline,compareLinks][views.indexOf(mode)]()
 return '<div class=discovery><div class="row viewNav"><b>Explore</b>'+tabs+'</div>'+body+'</div>'
}
function addPair(a,b){
 for(const i of [a,b]){
  refPin(i)
  if(!included.has('r'+i))included.set('r'+i,{...materials.get('r'+i),note:''})
 }
 syncContext('Both excerpts included')
}
