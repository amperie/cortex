import test from 'node:test';
import assert from 'node:assert/strict';
import {driveConnector} from '../src/ingestion/drive-oauth.mjs';

test('a delayed duplicate folder confirmation cannot reuse a completed Google sign-in',async()=>{
  let app,connections=0,release;
  const delayed=new Promise(resolve=>{release=resolve});
  const db={async query(sql,params){
    if(sql.startsWith('INSERT INTO drive_oauth_app')){
      app={client_id:params[0],secret:params[1],callback:params[2]};return {rowCount:1};
    }
    if(sql.startsWith('SELECT * FROM drive_oauth_app'))return {rows:[app]};
    if(sql.startsWith('INSERT INTO drive_connections')){connections++;return {rowCount:1}}
    assert.fail('Unexpected database operation');
  }};
  let reads=0;
  const http=async url=>{
    if(url.includes('/token'))return Response.json({access_token:'access',refresh_token:'refresh',scope:'https://www.googleapis.com/auth/drive.readonly'});
    if(++reads===1)await delayed;
    return Response.json({id:'folder',name:'Lab',mimeType:'application/vnd.google-apps.folder'});
  };
  const d=driveConnector(db,'a-test-only-key',{http});
  await d.setup({clientId:'fixture.apps.googleusercontent.com',secret:'secret'},'http://localhost');
  const {cookie:browser,url}=await d.start();
  assert.throws(()=>d.pairing(browser));
  const params=new URL(url).searchParams;params.set('code','code');
  await d.callback(browser,params);
  const {code}=d.pairing(browser);
  const cookie=d.claim(code);
  assert.throws(()=>d.claim(code));
  await assert.rejects(d.choose(browser,{action:'folders'}));
  const first=d.choose(cookie,{action:'connect',folder:'folder',account:'one'});
  await d.choose(cookie,{action:'connect',folder:'folder',account:'two'});
  release();await assert.rejects(first);assert.equal(connections,1);
});
