import {block,btn,note,row,stack} from './ui.js'

export function blocked(v,question,{reason,localStatus}={}){
 const messages={
  'local unavailable':localStatus==='Disabled'?'Local inference is off. Enable it in Admin → Models & GPUs and wait for Ready.':'The local model was not ready. Check its status in Admin → Models & GPUs.',
  'runtime unavailable':'The local inference endpoint is not configured.',
  'requested provider unavailable':'Local inference is disabled for this task. Check the route in Admin.',
  'task routing disabled or restricted':'This model route is disabled or restricted. Check model routing in Admin.',
  'input budget exceeded':'The question and context exceeded the model input limit. Shorten the context and try again.',
  'invalid output':'The model replied, but Cortex could not read the required response format. Try again.',
  'provider HTTP 413':'The local model ran out of context or GPU memory. Reduce the working context.',
  'provider HTTP 503':'The local model is busy. Try again shortly.',
  'task busy':'Another question is being planned. Try again shortly.'
 }
 const search=btn('Search passages instead',()=>{
  v.cache.search={query:question,source:'All',knowledge:'All',strategy:'hybrid',run:true}
  location.hash='search'
 })
 return stack(block('warn',messages[reason]||'The model could not complete this step.'),reason?note('Model status: '+(localStatus&&localStatus!=='Ready'?localStatus:reason)):null,
  row(question.length<=1000?search:null,btn('Check models',()=>{location.hash='admin'},'link')))
}
