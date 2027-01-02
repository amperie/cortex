import {z} from 'zod';

const key=z.string().regex(/^[A-Za-z0-9_.:-]{1,200}$/);
const text=z.string().trim().min(1).max(4096);
const number=z.number().finite();
const index=z.number().int().safe().nonnegative();
const clock=z.string().datetime({offset:true});
const tracker={tracker:text.optional(),run_id:text.optional()};
const fields={
  campaign:{title:text},
  run:{campaign:text.optional(),attempt:text.optional(),configuration_digest:text.optional(),
    dataset_revision:text.optional(),protocol:text.optional(),...tracker},
  state:{phase:text,campaign:text.optional(),run:text.optional(),step:index.optional()},
  measurement:{metric:text,value:number,unit:text.optional(),split:text.optional(),uncertainty:number.nonnegative().optional(),
    step:index.optional(),run:text.optional(),dataset_revision:text.optional(),protocol:text.optional(),...tracker},
  artifact:{digest:text,media_type:text.optional()},
  investigation:{question:text},hypothesis:{statement:text},decision:{statement:text,rationale:text.optional()},
  finding:{statement:text,limitations:text.optional()},paper:{title:text,doi:text.optional()}
};
export const publicationKind=z.enum(Object.keys(fields));
const link=z.object({kind:publicationKind,id:key,relation:z.enum(['part_of','reports','cites','tests','supports','challenges','produced','supersedes'])}).strict();
const body=z.object({kind:publicationKind,id:key,locator:key,effective:clock.nullable(),
  status:z.enum(['recorded','published','completed','proposed','accepted','rejected','failed','retracted']),
  fields:z.record(z.unknown()),links:z.array(link).max(100)}).strict();
const binding={version:z.literal('1.0'),instance:key,dataset:key,policy:index.positive()};
const event=z.object({...binding,kind:publicationKind,id:key,observed:clock,revision:index.positive(),
  event_id:key,operation:z.enum(['upsert','withdraw']),record:body.nullable()}).strict();
const description=z.object({...binding,generation:key,schema:z.literal('publication-v1'),operations:z.array(key),checked:clock});
const cursor=z.string().min(1).max(2048);
const page=z.object({...binding,generation:key,checked:clock,last_complete_inventory:clock.nullable(),
  watermark:index,next:cursor.nullable(),checkpoint:cursor.nullable(),complete:z.boolean(),items:z.array(event).max(100)});
export function reject(code,message){throw Object.assign(Error(message),{code});}
function check(yes){if(!yes)reject(502,'Invalid Researcher response');}
function parse(schema,value){
  const result=schema.safeParse(value);
  check(result.success);
  return result.data;
}

export function researcherClient(source,request=fetch){
  if(!/^CORTEX_RESEARCHER_[A-Z0-9_]+$/.test(source.tokenEnv))reject(503,'Expected dedicated Researcher token');
  const url=new URL(source.origin), token=process.env[source.tokenEnv];
  if(url.username||url.password||url.origin!==source.origin||
    !(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))||
    !token||token.length<32||!source.instance||!source.dataset||!source.generation)
    reject(503,'Invalid Researcher enrollment');
  const signal=AbortSignal.timeout(45000);
  async function get(op,args={}){
    const endpoint=new URL('/v1/publications/'+op,url);
    endpoint.search=new URLSearchParams(args);
    let response;
    try{response=await request(endpoint,{headers:{authorization:'Bearer '+token},signal,redirect:'error'});}
    catch{reject(503,'Researcher unavailable');}
    if([401,403].includes(response.status))reject(403,'Researcher grant unavailable');
    if(response.status===409)reject(409,'Researcher checkpoint expired');
    if(response.status===404)reject(404,'Researcher publication unavailable');
    if(!response.ok)reject(503,'Researcher unavailable');
    let data;
    try{
      const chunks=[];let bytes=0;
      for await(const chunk of response.body){
        if((bytes+=chunk.length)>8_000_000)throw Error();
        chunks.push(chunk);
      }
      data=JSON.parse(Buffer.concat(chunks).toString());
    }catch{reject(502,'Malformed Researcher response');}
    check(data?.instance===source.instance&&data.dataset===source.dataset);
    return data;
  }
  function validate(item,policy){
    const {kind,id,record,revision}=item;
    check(item.instance===source.instance&&item.dataset===source.dataset&&item.policy===policy&&
      item.event_id===source.generation+':'+revision);
    if(item.operation==='withdraw')check(record===null);
    else{
      check(record?.id===id&&record.kind===kind);
      const f=parse(z.object(fields[kind]).strict(),record.fields);
      check(!!f.run_id===!!f.tracker&&(kind!=='run'||f.campaign||f.run_id));
    }
    return item;
  }
  async function describe(){
    const info=parse(description,await get('describe'));
    check(info.generation===source.generation&&['snapshot','changes','resolve'].every(op=>info.operations.includes(op)));
    return info;
  }
  async function* pages(policy,checkpoint,previous=0){
    const op=checkpoint?'changes':'snapshot';
    let after=checkpoint,high;
    for(let i=0;i<500;i++){
      const p=parse(page,await get(op,after?{cursor:after}:{}));
      high??=p.watermark;
      check(p.generation===source.generation&&p.policy===policy&&high===p.watermark&&high>=previous&&
        p.complete===!!p.checkpoint&&p.complete===!p.next&&(p.complete||p.items.length>0));
      for(const item of p.items){
        validate(item,policy);
        check(item.revision>previous&&item.revision<=high&&(checkpoint||item.record));
        previous=item.revision;
      }
      yield p;
      if(p.complete)return;
      after=p.next;
    }
    reject(503,'Researcher sync exceeded page budget');
  }
  async function resolve(kind,id,revision,policy){
    const item=validate(parse(event,await get('resolve',{kind,id,revision})),policy);
    check(item.kind===kind&&item.id===id&&item.revision===revision&&item.record);
    return item;
  }
  return {describe,pages,resolve};
}
