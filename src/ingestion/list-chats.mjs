import {readFileSync} from 'node:fs';
import {localLibrary,scan} from './sources.mjs';

const chats=new Map();
const feed=JSON.parse(readFileSync(0,'utf8'));
for await(const chat of feed.sessionLibrary?localLibrary(feed):scan(feed)){
  if(chat.failure)throw Error(chat.failure);
  if(chats.has(chat.id))throw Error('Duplicate conversation ID');
  chats.set(chat.id,{id:chat.id,title:chat.title,project:chat.project,turns:chat.turns?.length,archived:chat.archived,projectless:chat.projectless});
}
console.log(JSON.stringify([...chats.values()].sort((a,b)=>a.title.localeCompare(b.title))));
