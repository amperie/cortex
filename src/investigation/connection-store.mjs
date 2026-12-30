import {timeWindow} from '../search/time-window.mjs';
import {randomUUID} from 'node:crypto';
import {evidenceRequest} from '../search/evidence.mjs';
import {permitsProject} from '../search/account-scope.mjs';

export function connectionStore(pool,control,b,settings,bank,projects,candidateTtlHours=24){
  const scope=[b.account,bank||'live'];
  async function open(ref){
    if(!permitsProject(settings,b.project,ref.project))throw Object.assign(Error('Source outside scope'),{code:403});
    const scope={...timeWindow(b),account:b.account,project:ref.project};
    if(ref.version){
      const {record:r}=await evidenceRequest(pool,'get',{...scope,version:ref.version},bank);
      return {...ref,event_time:r.event_time,time_basis:r.time_basis,time_precision:r.time_precision,record:r.native_id,kind:r.source,current:r.current,excerpt:JSON.stringify({id:r.native_id,title:r.title,metrics:r.payload.metrics,params:r.payload.params,unit:r.payload.unit,population:r.payload.population})};
    }
    const p=await evidenceRequest(pool,'passage',{...scope,passage:ref.passage},bank);
    return {...p,passage:ref.passage,project:ref.project};
  }
  async function visible(ref){
    if(!ref)return true;
    if(projects&&!projects.has(ref.project))return false;
    if(!permitsProject(settings,b.project,ref.project))return false;
    try{
      const p=await open(ref);
      return p.current&&p.excerpt.includes(ref.quote);
    }catch(e){if(e.code===404)return false;throw e}
  }
  const accessible=async r=>permitsProject(settings,b.project,r.project)&&await visible(r.anchor)&&await visible(r.suggestion.citation);
  return {
    visible,open,
    async search(query){
      const {rows}=await control.query("SELECT * FROM connection_suggestions WHERE account=$1 AND bank=$2 AND status='saved' AND to_tsvector('english',rationale||' '||brief) @@ plainto_tsquery('english',$3) ORDER BY created DESC LIMIT 10",[...scope,query]);
      const hits=[];for(const r of rows)if(await accessible(r))hits.push(r.suggestion.citation);
      return hits;
    },
    async notes(p){
      const {rows}=await control.query("SELECT * FROM connection_suggestions WHERE account=$1 AND bank=$2 AND status='saved' AND suggestion->'citation'->>'record'=$3 AND suggestion->'citation'->>'project'=$4 ORDER BY created DESC LIMIT 5",[...scope,p.record,p.project]);
      const notes=[];for(const r of rows)if(await accessible(r))notes.push(r.rationale);
      return notes;
    },
    async candidate(brief,anchor,suggestion){
      await control.query("DELETE FROM connection_suggestions WHERE account=$1 AND bank=$2 AND status='candidate' AND created < now()-$3*interval '1 hour'",[...scope,candidateTtlHours]);

      const {rows}=await control.query("SELECT id FROM connection_suggestions WHERE account=$1 AND bank=$2 AND project=$3 AND brief=$4 AND anchor IS NOT DISTINCT FROM $5::jsonb AND status='dismissed' AND suggestion->'citation'->>'record'=$6 AND suggestion->'citation'->>'project'=$7 LIMIT 1",[...scope,b.project,brief,anchor,suggestion.citation.record,suggestion.citation.project]);
      if(rows.length)return;
      const id=randomUUID();
      await control.query('INSERT INTO connection_suggestions(id,account,bank,project,brief,anchor,suggestion) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,...scope,b.project,brief,anchor,suggestion]);
      return id;
    },
    async feedback(){
      if(b.action==='list'){
        const {rows}=await control.query("SELECT id,project,brief,anchor,suggestion,rationale FROM connection_suggestions WHERE account=$1 AND bank=$2 AND status='saved' ORDER BY created DESC",scope);
        const saved=[];for(const r of rows)if(await accessible(r))saved.push(r);return {saved};
      }
      if(!['save','dismiss'].includes(b.action)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.id)||typeof b.rationale!=='string'||b.rationale.length>1000||(b.action==='save'&&!b.rationale.trim()))throw Object.assign(Error('Invalid connection decision'),{code:400});
      const {rows:[r]}=await control.query("SELECT * FROM connection_suggestions WHERE account=$1 AND bank=$2 AND project=$3 AND id=$4 AND (status<>'candidate' OR created>=now()-$5*interval '1 hour')",[...scope,b.project,b.id,candidateTtlHours]);
      if(!r||!await accessible(r))throw Object.assign(Error('Connection unavailable'),{code:404});
      const status=b.action==='save'?'saved':'dismissed';
      await control.query('UPDATE connection_suggestions SET status=$2,rationale=$3 WHERE id=$1',[b.id,status,b.rationale.trim()]);return {id:b.id,status};
    }
  };
}
