import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';

test('NURESA pilot: MCP search and evidence, browser selection, follow-up and native citations',
  {skip:process.env.CORTEX_PILOT_DRILL!=='1',timeout:60000},async t=>{
  const env=process.env;
  const transport=new StdioClientTransport({command:process.execPath,args:['src/evidence-mcp.mjs'],env:{
    ...env,CORTEX_URL:env.CORTEX_URL,CORTEX_TOKEN:env.ADMIN_TOKEN,CORTEX_ACCOUNT:'nuresa',CORTEX_PROJECT:'blind-6-2'
  }});
  const client=new Client({name:'qualification',version:'1.0'});
  await client.connect(transport);t.after(()=>client.close());
  assert.ok((await client.listTools()).tools.some(x=>x.name==='memory_investigate'));
  const call=async(name,args)=>JSON.parse((await client.callTool({name,arguments:args})).content[0].text);
  const start=performance.now(),records=await call('memory_search',{kind:'state',limit:2});
  assert.ok(records.count>0);
  const pub=await call('memory_get_evidence',{version:records.hits[0].version});
  const run=pub.neighbors.find(n=>n.kind==='run');
  assert.equal(run.native_id,pub.record.payload.run_reference);
  t.diagnostic('MCP scoped search plus exact publication-to-run lookup: '+Math.round(performance.now()-start)+' ms');
  const {chromium}=await import(env.CORTEX_PLAYWRIGHT_MODULE||'playwright');
  const browser=await chromium.launch();t.after(()=>browser.close());
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(env.CORTEX_URL);
  const login=page.getByRole('button',{name:'Connect',exact:true});
  if(await login.isVisible()){
    await page.locator('input[type=password]').fill(env.ADMIN_TOKEN);
    await login.click();
  }
  const search=page.locator('#evidence-search');
  await search.locator('[name=account]').selectOption('nuresa');await search.locator('[name=project]').selectOption('blind-6-2');
  await search.locator('[name=kind]').selectOption('run');
  const begin=performance.now();await search.getByRole('button',{name:'Search evidence'}).click();
  await page.locator('#evidence-list button').first().waitFor();
  t.diagnostic('Browser search click to visible result: '+Math.round(performance.now()-begin)+' ms');
  await page.locator('#evidence-all').click();
  await page.waitForFunction(()=>document.querySelector('#evidence-status').textContent.includes('selected'));
  const runs=await call('memory_search',{kind:'run',limit:100});
  assert.equal(await page.locator('#evidence-status').textContent(),runs.count+' records selected');
  for(const question of ['How many runs are selected?','What is the mean adjacent.D-real?']){
    await page.locator('#evidence-question input').fill(question);await page.locator('#evidence-question button').click();
    await page.locator('#evidence-answer h3').filter({hasText:question}).waitFor();
    const answer=await page.locator('#evidence-answer h3').last().locator('xpath=following-sibling::p[1]').textContent();
    if(question.startsWith('How many'))assert.ok(answer.includes(runs.count+' accessible records'));
    else assert.match(answer,/adjacent\.D-real in mlflow-runs: \d+ numeric observations, range .+, mean [-\d.e+]+/);
  }
  await page.locator('#evidence-answer details summary').first().click();
  await page.locator('#evidence-answer details button').first().click();
  await page.locator('#evidence-detail pre').waitFor();
  assert.ok(page.url().includes('source='));
  const cited=await call('memory_get_evidence',{version:new URLSearchParams(new URL(page.url()).hash.slice(1)).get('source')});
  assert.deepEqual(JSON.parse(await page.locator('#evidence-detail pre').textContent()),cited.record.payload);
  assert.equal(errors.length,0);
});
