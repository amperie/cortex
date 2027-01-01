import {parseDocument,isMap,isAlias,visit} from 'yaml';

export const authoredContentTypes=[
  {id:'result',label:'Result reports',defaultLabel:'Result',groups:['results']},
  {id:'description',label:'Descriptions',defaultLabel:'Description'},
  {id:'summary',label:'Summaries',defaultLabel:'Summary'},
  {id:'note',label:'Notes',defaultLabel:'Note'}
];
export const noteTypes=authoredContentTypes.map(t=>t.id);
const text=(value,max=512)=>typeof value==='string' && value.trim() && value.length<=max && !/[\u0000-\u001f]/.test(value)?value.trim():null;
function sourceUrl(value){
  if(!text(value,2048))return;
  try{
    const u=new URL(value);
    if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return;
    if(u.search && !/^\?o=\d+$/.test(u.search))return;
    if(u.hash && !/^#\/(?:ml\/)?experiments\/[A-Za-z0-9_-]+\/runs\/[A-Za-z0-9_-]+\/?$/.test(u.hash))return;
    return u.href;
  }catch{}
}
function repository(value){
  if(!text(value))return;
  return /^(?:https:\/\/github\.com\/|git@github\.com:)?([a-z0-9._-]+\/[a-z0-9._-]+?)(?:\.git)?\/?$/i.exec(value)?.[1].toLowerCase();
}

function references(entries){
  if(!Array.isArray(entries)||entries.length>100)throw Error();
  const refs=[];
  for(const ref of entries){
    if(!ref||typeof ref!=='object'||Array.isArray(ref))throw Error();
    const role=text(ref.role),url=sourceUrl(ref.url),repo=repository(ref.repository);
    const u=url?new URL(url):null;
    const locator=u && /^(.*?)\/(?:ml\/)?experiments\/([A-Za-z0-9_-]+)\/runs\/([A-Za-z0-9_-]+)\/?$/.exec(u.hash?u.hash.slice(1):u.pathname);
    const run=text(ref.run_id)??locator?.[3];
    const tracker=text(ref.tracking_instance);
    if(ref.tracking_instance!=null && !(tracker && (/^[A-Za-z0-9_-]+$/.test(tracker)||sourceUrl(tracker))))throw Error();
    const instance=tracker?.replace(/\/$/,'')??(locator && !u.search?(u.origin+(u.hash?u.pathname:locator[1])).replace(/\/$/,''):null);
    if(ref.url && !url)throw Error();
    if(tracker && locator && !u.search && /^https?:/i.test(tracker) && tracker.replace(/\/$/,'')!==(u.origin+(u.hash?u.pathname:locator[1])).replace(/\/$/,''))throw Error();
    if(ref.run_id!=null && (!text(ref.run_id)||locator && ref.run_id!==locator[3]))throw Error();
    if(run || ref.type==='mlflow_run' && url)refs.push({type:'mlflow_run',...(run&&{run_id:run}),...(instance&&{tracking_instance:instance}),...(locator&&{experiment_id:locator[2]}),...(url&&{url}),...(role&&{role})});
    if(ref.repository||ref.commit){
      const commit=text(ref.commit,64);
      if(!repo || commit&&!/^(?:[a-f\d]{7,40}|[a-f\d]{64})$/i.test(commit))throw Error();
      refs.push({type:'git_revision',repository:repo,...(commit&&{commit:commit.toLowerCase()}),...(typeof ref.dirty==='boolean'&&{dirty:ref.dirty})});
    }else if(!run && ref.type!=='mlflow_run' && url)refs.push({type:'source',url});
  }
  return refs;
}

export function noteDeclaration(body){
  if(typeof body!=='string'||!/^\uFEFF?---[ \t]*\r?\n/.test(body))return {};
  const header=/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m.exec(body.slice(0,65536));
  try{
    if(!header)throw Error();
    const doc=parseDocument(header[1],{uniqueKeys:true,strict:true});
    if(doc.errors.length||doc.warnings.length||!isMap(doc.contents))throw Error();
    visit(doc,(_,node)=>{if(isAlias(node))throw Error()});
    const data=doc.toJS({maxAliasCount:0}),out={};
    if(data.schema_version!=null && data.schema_version!==1)throw Error();
    if(data.content_type!=null){
      if(!noteTypes.includes(data.content_type))throw Error();
      out.content_type=data.content_type;
    }
    for(const key of ['project','project_name','title']){
      if(data[key]==null)continue;
      if(!text(data[key]))throw Error();
      out[key]=data[key].trim();
    }
    if(data.references!=null)out.references=references(data.references);
    return out;
  }catch{return {diagnostic:'Invalid or unsupported note metadata'};}
}

export async function storeNoteDeclaration(db,account,id,body){
  const declaration=noteDeclaration(body);
  if(!Object.keys(declaration).length){
    await db.query('DELETE FROM document_note_declarations WHERE account=$1 AND id=$2',[account,id]);
    return;
  }
  await db.query('INSERT INTO document_note_declarations(account,id,declaration) VALUES($1,$2,$3) ON CONFLICT(account,id) DO UPDATE SET declaration=excluded.declaration WHERE document_note_declarations.declaration IS DISTINCT FROM excluded.declaration',[account,id,declaration]);
}

// Read only bounded headers. The surrounding migration serializes writers and checkpoints atomically.
export async function backfillNoteDeclarations(db){
  let cursor=null;
  for(;;){
    const {rows}=await db.query("SELECT account,id,left(pages->>0,65536) AS header FROM documents WHERE (kind='markdown' OR (kind IN ('github','file') AND title ~* '\\.(md|markdown)$')) AND ltrim(left(pages->>0,4),chr(65279)) LIKE '---%' AND ($1::text IS NULL OR (account,id)>($1,$2)) ORDER BY account,id LIMIT 100",[cursor?.account??null,cursor?.id??null]);
    for(const row of rows)await storeNoteDeclaration(db,row.account,row.id,row.header);
    if(rows.length<100)return;
    cursor=rows.at(-1);
  }
}
