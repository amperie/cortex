import {readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';
const [out,...files]=process.argv.slice(2);
if(!out||!files.length)throw Error('Supply an output prefix and one or more run JSONL files');
const read=file=>readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
const rows=files.flatMap(file=>read(file).map(row=>({...row,phase:basename(file,'.jsonl')})));
const sources=new Map(rows.filter(r=>r.id==='conversation'&&r.data?.messages).map(r=>[r.expected,r.data.messages]));
const normalize=s=>(s||'').toLowerCase().replace(/\s+/g,' ').trim();
const lookup=new Set(['full-text','vectors','passages','recall-passages','discover_sources','recall','search','auto','configured']);
const details=[], ranks=new Map();
for(const r of rows){
 if(r.id==='rubric')continue;
 const scored=lookup.has(r.id)&&sources.has(r.expected)&&Array.isArray(r.data?.hits);
 const phrase=normalize(r.body.query||r.body.task||r.body.args?.query);
 const messages=sources.get(r.expected)||[];
 const wanted=messages.find(m=>normalize(m.body).startsWith(phrase)&&phrase)||messages.find(m=>m.role==='user');
 const items=(r.data?.hits||[]).map((hit,i)=>{
  const turn=sources.get(hit.record)?.find(m=>m.turn===hit.part);
  const excerpt=normalize(hit.excerpt||hit.text);
  return {rank:i+1,record:hit.record,passage:hit.passage,
   accuracy:!turn||!excerpt?'unverified':normalize(turn.body).includes(excerpt)?'verbatim':'needs review',
   relevance:scored?(hit.record!==r.expected?'other source':hit.part===wanted?.turn?'target request':'target conversation'):undefined};
 });
 const rank=items.find(x=>['target request','target conversation'].includes(x.relevance))?.rank;
 if(scored){
  const group=ranks.get(r.id)||[];group.push(rank||0);ranks.set(r.id,group);
 }
 details.push({phase:r.phase,method:r.id,account:r.body.account,project:r.body.project,title:r.title,query:phrase||r.body.question,ms:r.ms,error:r.error,stop:r.data?.stop,state:r.data?.state,
  targetRank:rank,lookupUtility:scored?(rank===1?'opens right chat first':rank<=5?'right chat in first five':rank?'requires deeper browsing':'expected chat missing'):undefined,items});
}

const lines=['| Method | Lists | Right chat first | Right chat in top five | Missing from list |','|---|---:|---:|---:|---:|'];
for(const [id,group] of ranks)lines.push('| '+[id,group.length,group.filter(n=>n===1).length,group.filter(n=>n&&n<=5).length,group.filter(n=>!n).length].join(' | ')+' |');
console.log(lines.join('\n'));
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const jobs=new Map(rows.filter(r=>['ask','summary'].includes(r.id)&&r.data?.id).map(r=>[r.data.id,r.body.question]));
const finalJobs=new Map(rows.filter(r=>r.id==='result').map(r=>[r.body.id,r.data]));
const cards=new Map(rows.filter(r=>r.id==='rubric').map(r=>[r.task,r]));
const decisiveTurns={
 'Compare MLflow train vs val runs':'item-42',
 'Investigate missing Alpaca order':'item-54',
 'Evaluate voting ensemble':'item-12',
 'Set up remote Ray server':'item-10',
 'Build parallel Python test harness':'item-119',
 'Visualize LLM activations':'item-3',
 'Test weighted algorithm signals':'item-1'
};
const reviewed=rows.filter(r=>r.id!=='rubric').map((r,i)=>{
 const d=r.data||{}, review=details[i], card=cards.get(r.body.task);
 const job=['ask','summary'].includes(r.id)?finalJobs.get(d.id):r.id==='result'?d:null;
 const query=r.body.task||r.body.question||r.body.query||r.body.args?.query||jobs.get(r.body.id)||r.body.action||'';
 let verdict=review.lookupUtility||'Operational check', evidence='';
 if(r.error)verdict='Request failed';
 else if(job){
  verdict=job.result?.status==='extractive'?'Quoted evidence only':job.state;
  evidence=job.result?.gap||job.result?.answer||'';
 }else if(card){
  verdict=card.matched.length===card.facts.length?'All fact markers present':card.matched.length?'Some fact markers present':'Expected fact markers absent';
  const position=(d.hits||[]).findIndex(h=>h.record===r.expected&&h.part===decisiveTurns[r.title]);
  evidence='Verified source turn '+decisiveTurns[r.title]+(position>=0?' at rank '+(position+1):' absent')+'. Matched '+card.matched.join(', ')+' / expected '+card.facts.join(', ');
 }else if(r.id==='connections')verdict=d.connections?.length?'Candidates returned':'No connections';
 else if(d.stop)verdict=d.stop;
 else if(r.id==='topics')verdict=(d.topics?.length||0)+' topics';
 else if(r.title==='Absent source control')verdict='Review absent-source handling';
 else if(r.id==='timeline'){
  const invalid=(d.hits||[]).some(h=>(r.body.eventBefore&&h.event_time>=r.body.eventBefore)||(r.body.eventFrom&&h.event_time<r.body.eventFrom));
  verdict=invalid?'Out-of-window result':(d.hits||[]).length+' results within requested range';
 }
 else if(r.id==='search_graph')verdict=(d.paths?.length||0)+' evidence paths';
 else if(r.id==='inspect_coverage')verdict=Array.isArray(d)&&!d.length?'No coverage entries':'Coverage returned';
 else if(r.id==='inspect')verdict=(d.records?.length||0)+' records available';
 else if(r.id==='graph')verdict=(d.links?.length||0)+' relationships available';
 else if(r.id==='conversation')verdict=d.messages?.length+' source messages';
 else if(['passage','cited-passage'].includes(r.id))verdict=d.record===r.expected&&d.passage===r.body.passage?'Opened requested source':'Source mismatch';
 else if(r.id==='search_arxiv'){
  verdict=(d.length||0)+' public paper candidates';
  evidence=(Array.isArray(d)?d:[]).map(p=>p.title).join(' | ');
 }
 else if(r.id==='guidance')verdict=(d.advice?.length||d.recommendations?.length)?'Guidance returned':'No advice or recommendations';
 else if(r.body.knownBy||r.body.query==='QZX-9137-absent-marker')verdict=d.hits?.length?'Unexpected hits':'Correct empty result';
 else if(r.id==='records')verdict=d.count+' structured records';
 else if(r.id==='members')verdict=d.hits?.length+' members returned';
 else if(r.id==='select')verdict=d.count+' selected';
 else if(r.id==='compare_records')verdict='Inspect returned comparison';
 const emptyControl=r.body.query==='QZX-9137-absent-marker'||r.body.knownBy==='2000-01-01T00:00:00Z'||r.body.eventBefore==='1900-01-01T00:00:00Z';
 const missing=r.title==='Absent source control';
 const verified=review.items.filter(h=>h.accuracy==='verbatim').length;
 let accuracy='No independent answer key for this response',relevance=verdict,usefulness=verdict;
 if(review.lookupUtility){
  accuracy=verified+' of '+review.items.length+' excerpts verified against a source turn';
  relevance=review.targetRank?'Expected conversation at rank '+review.targetRank:'Expected conversation absent';
 }
 if(card){
  const rank=d.hits?.findIndex(h=>h.record===r.expected&&h.part===decisiveTurns[r.title])??-1;
  accuracy=card.matched.length+' of '+card.facts.length+' expected fact markers present';
  relevance=rank>=0?'Decisive turn at rank '+(rank+1):'Decisive turn absent';
  usefulness=rank>=0&&rank<5?'Source available in first five':d.claims?.length?'Review claims and citations':rank>=5?'Requires deeper browsing':'Independent verification required';
 }
 if(emptyControl&&!r.error){
  accuracy=d.hits?.length?'Failed empty-result control':'Passed empty-result control';
  relevance=accuracy;usefulness=d.hits?.length?'Misleading results':'Correctly excludes out-of-scope evidence';
 }
 if(job?.result?.status==='extractive'){
  const refs=job.result.citations||[],excerpts=job.result.excerpts||[];
  const exact=excerpts.filter(e=>{const ref=refs.find(v=>v.passage===e.passage);return ref&&sources.get(ref.record)?.some(m=>m.turn===ref.part&&normalize(m.body).includes(normalize(e.text)))}).length;
  accuracy=exact+' of '+excerpts.length+' returned excerpts verified against original turns';
  relevance='Quotes from selected evidence';usefulness='User must derive the answer from previews';
 }
 if(['record','cited-record'].includes(r.id)&&!missing&&!r.error){
  accuracy=String(d.record?.version??d.version)===String(r.body.version)?'Requested version verified':'Version unverified';
  relevance=accuracy;usefulness=accuracy;
 }
 if(r.id==='topics'&&r.body.action==='describe'&&!r.error){
  relevance='Requested topic description';usefulness=d.name||d.summary||d.topic?'Description available':'Inspect description response';
 }
 if(r.id==='select'&&r.body.passages){
  const expected=new Set(r.body.passages).size;
  accuracy=d.count===expected?'Exact requested count':'Selection count mismatch';
  relevance='Requested passage selection';usefulness=accuracy;
 }
 if(r.id==='conversation'&&d.messages){
  accuracy=d.title===r.title?'Title matches catalog':'Title differs from catalog';
  relevance='Original source opened';usefulness=d.messages.length?'Can verify the conversation directly':'No messages to inspect';
 }
 if(['cited-passage','passage'].includes(r.id)&&!missing){
  accuracy=verdict;relevance='Requested citation';usefulness=verdict;
 }
 if(r.id==='document'&&!missing&&!r.error){
  accuracy=d.title===r.title?'Page title matches inventory':'Page title differs from inventory';
  relevance='Requested document and page';usefulness=d.body?.trim()?'Page text available':'No page text';
 }
 if(r.id==='original'&&!r.error){
  accuracy='Received '+d.bytes+' bytes; content not independently compared';
  relevance='Requested original';usefulness=d.bytes>0?'Original retrievable':'Empty original';
 }
 if(r.title==='Attachment marked unavailable'&&/^404\b/.test(r.error||'')){
  verdict='Unavailable as listed in inventory';
 }
 if(r.id==='records'&&d.count===0){
  relevance='No matching structured records';usefulness='Cannot verify a measurement from this result';
 }
 if(r.id==='topics'&&r.body.action==='settings'&&!r.error)verdict=relevance=usefulness='Topic settings available';
 if(r.error){accuracy='No answer to verify';relevance='No result';usefulness='Request failed';}
 if(missing&&/^404\b/.test(r.error||'')){accuracy='Correctly reports missing source';relevance=accuracy;usefulness='Clear absence';}
 if(r.id==='vectors'&&d.channels?.semantic==='unavailable'&&!review.items.length){
  verdict='Semantic channel unavailable';accuracy='No evidence to verify';relevance='No results';usefulness='Cannot complete lookup';
 }
 if(r.title==='Attachment marked unavailable'&&/^404\b/.test(r.error||'')){
  accuracy='Matches attachment inventory';relevance='Requested unavailable file';usefulness='Absence correctly reported';
 }
 Object.assign(review,{query,accuracy,relevance,usefulness,judgment:verdict});
 evidence=[evidence,'Accuracy — '+accuracy,'Relevance — '+relevance,'Usefulness — '+usefulness].filter(Boolean).join(' · ');
 const items=(d.hits||[]).map((h,n)=>'<li>'+escape(h.excerpt||h.text||h.title||h.native_id)+' <small>'+escape([review.items[n]?.accuracy,review.items[n]?.relevance].filter(Boolean).join(' · '))+'</small></li>').join('');
 const excerpt=job?.result?.excerpts?.map(e=>e.text).join('\n')||JSON.stringify(d.claims||d.connections||d.advice||'').slice(0,1400);
 return '<tr><td>'+escape(r.phase)+'</td><td>'+escape(r.title)+'</td><td>'+escape(r.id)+'</td><td>'+escape(query)+'</td><td><details><summary>'+escape(verdict)+'</summary>'+escape([r.error,evidence,d.reason,d.stop].filter(Boolean).join(' · '))+'<p>'+escape(excerpt)+'</p><ol>'+items+'</ol></details></td><td>'+r.ms+'</td></tr>';
});
writeFileSync(out+'-review.json',JSON.stringify(details));
writeFileSync(out+'.html','<!doctype html><meta charset="utf-8"><title>Cortex acceptance review</title><style>body{font:15px system-ui;margin:2rem}table{border-collapse:collapse;width:100%}td,th{padding:.45rem;text-align:left;vertical-align:top;border-bottom:1px solid #ccc}small{color:#485}li{margin:.5em 0}summary{cursor:pointer}</style><h1>Cortex acceptance review</h1><p>Open a judgment to inspect ranked excerpts. Source accuracy checks compare excerpts with original conversation turns. Other sources can also be relevant. Fact markers measure evidence availability and require interpretation.</p><input aria-label="Filter requests" placeholder="Filter requests" oninput="for(const r of document.querySelectorAll(\'tbody tr\'))r.hidden=!r.textContent.toLowerCase().includes(this.value.toLowerCase())"><table><thead><tr><th>Phase</th><th>Source or scope</th><th>Method</th><th>Request</th><th>Judgment</th><th>ms</th></tr></thead><tbody>'+reviewed.join('')+'</tbody></table>');
