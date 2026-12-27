import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const run=promisify(execFile);
const cases=[
  [undefined,undefined,'INFO WARN ERROR','INFO WARN ERROR'],
  ['DEBUG',undefined,'DEBUG INFO WARN ERROR','INFO WARN ERROR'],
  [undefined,'DEBUG','INFO WARN ERROR','DEBUG INFO WARN ERROR'],
  ['DEBUG','WARN','DEBUG INFO WARN ERROR','WARN ERROR'],
  ['WARN','DEBUG','WARN ERROR','DEBUG INFO WARN ERROR'],
];
const runtimes=[
  ['Node',process.execPath,['--input-type=module','-e',`
    import {callApi} from './src/mcp-operations.mjs';
    let status=200;
    globalThis.fetch=async()=>new Response(null,{status});
    for(status of [200,403,503]) await callApi('memory_search','https://private-query.invalid',{});
  `]],
  ['Python',process.env.CORTEX_TEST_PYTHON,['-B','-c',`
import sys
sys.path.insert(0,'deploy')
from cortex_logging import log
for method in (log.debug,log.info,log.warning,log.error): method('fixture')
`]],
];
for(const [runtime,exe,args] of runtimes){
  test(runtime+' independently filters file and stderr',{skip:!exe},async t=>{
    const dir=await mkdtemp(join(tmpdir(),'cortex-logging-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    for(const [i,[file,consoleLevel,wantFile,wantConsole]] of cases.entries()){
      const path=join(dir,String(i),'events.log');
      const env={...process.env,CORTEX_LOG_FILE:path};
      delete env.CORTEX_LOG_FILE_LEVEL;delete env.CORTEX_LOG_CONSOLE_LEVEL;
      if(file)env.CORTEX_LOG_FILE_LEVEL=file;
      if(consoleLevel)env.CORTEX_LOG_CONSOLE_LEVEL=consoleLevel;
      const {stdout,stderr}=await run(exe,args,{env});
      assert.equal(stdout,'');
      for(const [output,expected] of [[stderr,wantConsole],[await readFile(path,'utf8'),wantFile]]){
        const rows=output.trim().split(/\r?\n/).map(s=>JSON.parse(s));
        const order=runtime==='Node'?['DEBUG','INFO','DEBUG','WARN','DEBUG','ERROR']:['DEBUG','INFO','WARN','ERROR'];
        assert.deepEqual(rows.map(r=>r.level),order.filter(level=>expected.split(' ').includes(level)));
        assert.ok(rows.every(r=>r.event && Number.isFinite(Date.parse(r.time))));
        assert.ok(!output.includes('private-query'));
      }
    }
  });
}
