const scalar=value=>['boolean','number','string'].includes(typeof value)?String(value):null;
const instant=ms=>Number.isFinite(ms)&&Math.abs(ms)<=8.64e15?new Date(ms).toISOString():null;

export const experimentContent={
  types:[{id:'run',label:'Experiment runs',groups:['results']},{id:'measurement',label:'Measurements',groups:['results']}],
  presenters:{'mlflow-runs':experimentPresentation,'mlflow-metrics':experimentPresentation}
};

export function experimentPresentation(source,payload={}){
  const facts=[],samples=[];
  const add=(label,value)=>{const s=scalar(value);if(s!==null)facts.push({label,value:s})};
  if(source==='mlflow-runs'){
    add('Status',payload.status);
    add('Experiment ID',payload.experiment);
    add('Started',instant(payload.start));add('Finished',instant(payload.end));
    for(const [k,v] of Object.entries(payload.metrics??{}))add('Metric · '+k,v);
    for(const [k,v] of Object.entries(payload.params??{}))add('Parameter · '+k,v);
  }else if(source==='mlflow-metrics'){
    add('Metric',payload.title);add('Unit',payload.unit);add('Run ID',payload.run);
    const points=Array.isArray(payload.samples)?payload.samples:[];
    for(const point of points.slice(-100)){
      if(!Array.isArray(point)||point.length!==3)continue;
      const [ms,step,value]=point;
      if(scalar(step)!==null&&scalar(value)!==null)samples.push({step:String(step),value:String(value),time:instant(ms)});
    }
    return {facts,samples,totalSamples:points.length};
  }
  return {facts,samples,totalSamples:0};
}
