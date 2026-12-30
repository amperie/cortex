import {z} from 'zod';
const instant=z.string().datetime({offset:true}).optional();
export const timeInput={eventFrom:instant,eventBefore:instant,knownBy:instant};
export function timeWindow(input){
  const data=z.object(timeInput).safeParse(input);
  if(!data.success||Date.parse(input.eventFrom)>=Date.parse(input.eventBefore))
    throw Object.assign(Error('Use an increasing event range and ISO timestamps with timezone'),{code:400});
  return data.data;
}
export async function applyWindow(db,input){
  const w=timeWindow(input);
  if(Object.values(w).some(Boolean))await db.query("SELECT set_config('cortex.event_from',$1,true),set_config('cortex.event_before',$2,true),set_config('cortex.known_by',$3,true)",[w.eventFrom??'',w.eventBefore??'',w.knownBy??'']);
}
export const clockFields='event_time,time_basis,time_precision,first_observed_at';
export const inWindow=(alias)=>`cortex_in_time_window(${alias}.event_time,${alias}.time_precision,${alias}.first_observed_at)`;

export const visibleAt=(alias)=>`(${alias}.current OR (${alias}.retired_at>nullif(current_setting('cortex.known_by',true),'')::timestamptz))`;
