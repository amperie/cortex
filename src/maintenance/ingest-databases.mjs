export const ingestName=/^ingest_[a-z0-9_]{1,56}$/;
export function databaseUrl(base,name){
  if(!ingestName.test(name))throw Error('Invalid ingest database');
  const url=new URL(base);url.pathname='/'+name;return url.href;
}
export function canBrowse(method,path){
  return method==='GET'?['/api/catalog','/api/inventory'].includes(path):
    method==='POST'&&['recall','analysis-review','inspect','topics','graph','original','passage','conversation','recall',
      'evidence/classified','evidence/search','evidence/get','evidence/passages','evidence/passage','evidence/members','evidence/result','evidence/guidance','evidence/guidance-passage','evidence/guidance-record','evidence/query-read','evidence/connections','evidence/connection-feedback'].includes(path.replace(/^\/api\//,''));
}
