import {timeInput} from '../search/time-window.mjs';
import {readFileSync} from 'node:fs';
import {z} from 'zod';

const sources=JSON.parse(readFileSync(new URL('./guidance-sources.json',import.meta.url)));
const phrase=z.string().trim().min(1).max(500);
const citation=phrase.refine(s=>!s.startsWith('passage:')||/^passage:[1-9]\d{0,17}$/.test(s),'Invalid passage reference');
export const guidanceInput={
  ...timeInput,
  project_filter:z.string().trim().min(1).max(512).optional().describe("Limit retrieval to this project; omit to search all your work."),
  mode:z.enum(['standards','experiment','investigate']).optional().describe('Use investigate for a general multi-step query, experiment for a single-pass study proposal, or standards for project guidance.'),
  resume:z.string().uuid().optional().describe('Reopen evidence from a previous investigation in the same scope.'),
  public_query:z.string().trim().min(1).max(512).optional().describe('Public search terms approved for external arXiv lookup.'),
  internal_only:z.boolean().optional(),
  provider:z.enum(['local','openai','anthropic']).optional().describe('Pin inference to one configured provider for this call, without fallback.'),
  project_brief:z.string().trim().min(1).max(6000).describe('Describe users, workflow, current and planned components, responsibilities and extension points.'),
  task:z.string().trim().min(1).max(2000).describe('Describe the decision, desired outcome and alternatives.'),
  constraints:z.array(phrase).max(12).optional(),unknowns:z.array(phrase).max(12).optional(),
  references:z.array(z.object({locator:phrase,revision:phrase.optional()})).max(8).optional()
};
const entrySchema=z.object({
  text:z.string().trim().min(1).max(1500),strength:z.enum(['instruction','recommendation']),
  requires:z.array(phrase).max(8),project:phrase.nullable(),sources:z.array(citation).max(8),
  status:z.enum(['approved','proposed','retired']),overrides:phrase.optional()
}).strict();
const seed=(id,text,strength,requires,refs,project=null)=>({id,revision:0,text,strength,requires,project,sources:refs,status:'approved'});
const seeds=[
  seed('concise','Keep code as concise as possible.','instruction',[],['concise']),
  seed('deployment','Never connect directly to the target machine to deploy. Deliver deployment changes by pushing to Git. Keep the install, up and down scripts in the repository. The installer must build the app, register its Docker images and install its systemd units. When the project has multiple services, provide one top-level systemd unit that starts and stops all of them. Have the up and down scripts operate that unit.','instruction',['deployment'],['deployment']),
  seed('ui','Organize the view around the user’s task. Lead with outcomes and allow drill-down into details.','recommendation',['ui'],['researcher']),
  seed('shell','Let the shared UI own navigation, workflow layout and common renderers. Let plugins supply domain-specific information.','recommendation',['ui','extensions','workflow'],['architecture','workflow','researcher']),
  seed('readable','Default to readable evidence. Keep raw JSON and Copy original available.','recommendation',['ui','evidence'],['evidence']),
  seed('legacy-icons','Preserve the existing object icons in the legacy UI.','instruction',['ui','parity'],['legacy'],'Quorum')
];
export async function entries(db,account,enrolled){
  const {rows}=await db.query('SELECT DISTINCT ON (id) id,revision,entry FROM guidance_revisions WHERE account=$1 ORDER BY id,revision DESC',[account]);
  const all=new Map((enrolled?seeds:[]).map(r=>[r.id,r]));
  for(const {id,revision,entry} of rows)all.set(id,{...entry,id,revision});
  return [...all.values()];
}
export async function currentRules(db,account,rows,enrolled){
  // Owner-published excerpts work before a chat is imported. Once present, its archive policy wins.
  const refs=Object.entries(sources);
  const {rows:chats}=enrolled?await db.query(`SELECT c.id,c.erased OR coalesce(c.choice,'')='skip' OR coalesce(p.choice,'')='skip'
    OR (coalesce(c.choice,'')<>'include' AND coalesce(p.choice,'')<>'include') AS hidden
    FROM chats c LEFT JOIN projects p USING(account,project) WHERE c.account=$1 AND c.id=ANY($2::text[])`,
    [account,refs.map(([,s])=>s.thread)]):{rows:[]};
  const hidden=new Set(chats.filter(c=>c.hidden).map(c=>c.id));
  return rows.filter(r=>r.sources.every(key=>!Object.hasOwn(sources,key)||(enrolled&&!hidden.has(sources[key].thread))));
}
export async function revise(db,account,b){
  const parsed=z.object({id:z.string().regex(/^[a-z0-9_-]{1,80}$/),revision:z.number().int().min(0).max(2147483646),entry:entrySchema}).safeParse(b);
  if(!parsed.success)throw Object.assign(Error('Invalid guidance revision'),{code:400});
  const {id,revision,entry}=parsed.data;
  const r=await db.query(`INSERT INTO guidance_revisions(account,id,revision,entry)
    SELECT $1,$2,$3::int+1,$4::jsonb WHERE $3=(SELECT coalesce(max(revision),0) FROM guidance_revisions WHERE account=$1 AND id=$2)
    ON CONFLICT DO NOTHING RETURNING revision`,[account,id,revision,entry]);
  if(!r.rowCount)throw Object.assign(Error('Guidance revision changed'),{code:409});
  return r.rows[0];
}
export function parseBrief(body){
  const parsed=z.object(guidanceInput).safeParse(body);
  if(!parsed.success)throw Object.assign(Error('Invalid guidance brief'),{code:400});
  return parsed.data;
}
export function resolveGuidance(rows,project,traits){
  const matched=rows.filter(r=>r.status==='approved'&&(!r.project||r.project===project)&&r.requires.every(t=>traits.has(t)));
  const overrides=new Set(matched.filter(r=>r.project===project).map(r=>r.overrides));
  const conflicts=[];
  for(const id of overrides){
    if(!id)continue;
    const alternatives=matched.filter(r=>r.project===project&&r.overrides===id);
    if(new Set(alternatives.map(r=>r.text)).size>1)conflicts.push({standard:id,alternatives:alternatives.map(r=>r.id)});
  }
  const ambiguous=new Set(conflicts.flatMap(c=>c.alternatives));
  const visible=matched.filter(r=>(r.project||!overrides.has(r.id))&&!ambiguous.has(r.id));
  const present=r=>({...r,sources:r.sources.map(k=>Object.hasOwn(sources,k)?sources[k]:{locator:k})});
  return {conflicts,instructions:visible.filter(r=>r.strength==='instruction').map(present),
    recommendations:visible.filter(r=>r.strength==='recommendation').sort((a,b)=>b.requires.length-a.requires.length).map(present)};
}
