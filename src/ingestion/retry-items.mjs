import {existsSync,readFileSync} from 'node:fs';

export function stopRequested(){
  const {CORTEX_MANUAL_REQUEST:id,CORTEX_REPLAY_CONTROL:dir}=process.env;
  return !!dir && /^[a-f0-9-]{36}$/.test(id) && existsSync(dir+'/stop-'+id);
}

// Large selections travel over stdin to avoid platform environment-size limits.
export function retryItems(){
  const raw=process.env.CORTEX_RETRY_STDIN==='1'?readFileSync(0,'utf8'):process.env.CORTEX_RETRY_ITEMS;
  return raw?JSON.parse(raw):null;
}
