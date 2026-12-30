import {readFileSync} from 'node:fs';
import {scan} from './sources.mjs';

const chats=new Map();
for await(const chat of scan(JSON.parse(readFileSync(0,'utf8')))){
  if(chat.failure)throw Error(chat.failure);
  if(chats.has(chat.id))throw Error('Duplicate conversation ID');
  chats.set(chat.id,{id:chat.id,title:chat.title,project:chat.project,turns:chat.turns.length});
}
console.log(JSON.stringify([...chats.values()].sort((a,b)=>a.title.localeCompare(b.title))));
