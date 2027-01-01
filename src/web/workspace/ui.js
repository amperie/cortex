export const $=s=>document.querySelector(s)
export function el(tag,props={},...children){
 const n=document.createElement(tag)
 Object.assign(n,props)
 n.append(...children.flat().filter(x=>x!=null))
 return n
}
export const block=(className,...nodes)=>el('div',{className},...nodes)
export const row=(...nodes)=>block('row',...nodes)
export const stack=(...nodes)=>block('stack',...nodes)
export const panel=(...nodes)=>block('panel stack',...nodes)
export const h=(text,level=2)=>el('h'+level,{},text)
export const note=text=>el('small',{},text)
export function label(text,input){
 if(typeof text==='string')input.setAttribute('aria-label',text)
 return el('label',{},text,input)
}
export const field=(props={})=>el('input',props)
export const btn=(text,onclick,className='')=>el('button',{type:'button',onclick,className},text)
export const check=(text,checked,change)=>el('label',{},field({type:'checkbox',checked,onchange:e=>change(e.target.checked)}),text)
export function select(items,value,change){
 const n=el('select',{onchange:e=>change(e.target.value)})
 for(const item of items){
  const [id,text]=Array.isArray(item)?item:[item,item]
  n.add(new Option(text,id,false,id===value))
 }
 return n
}
export const link=(text,href)=>el('a',{href},text)
export const date=v=>v?new Date(v).toLocaleString():'Date unavailable'
export const notice=text=>$('#notice').textContent=text
export function dialog(title,...content){
 const d=$('dialog'),heading=h(title)
 heading.id='dialog-title'
 d.replaceChildren(stack(row(heading,btn('Close',()=>d.close(),'end')),...content))
 if(!d.open)d.showModal()
 return d
}
export async function api(path,body,signal){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal,cache:'no-store'})
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'Request failed ('+r.status+')')
 return data
}
export function form(text,submit,...parts){
 const button=el('button',{type:'submit',className:'primary'},text)
 return el('form',{className:'row',onsubmit:async e=>{
  e.preventDefault()
  if(button.disabled)return
  button.disabled=true
  try{await submit()}catch(error){if(error.name!=='AbortError')notice(error.message)}
  finally{button.disabled=false}
 }},...parts,button)
}
