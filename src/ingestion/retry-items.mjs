import {readFileSync} from 'node:fs';

// Large selections travel over stdin to avoid platform environment-size limits.
export function retryItems(){
  const raw=process.env.CORTEX_RETRY_STDIN==='1'?readFileSync(0,'utf8'):process.env.CORTEX_RETRY_ITEMS;
  return raw?JSON.parse(raw):null;
}
