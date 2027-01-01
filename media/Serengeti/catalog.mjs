// Run under Node 24. No network, DOM or generated game assets required.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const at=name=>new URL(name,import.meta.url);
const file=at('Serengeti.pack');
const source=gunzipSync(readFileSync(file)).toString('utf8');
const begin='/* SERENGETI_MENU_BEGIN */',end='/* SERENGETI_MENU_END */';
const start=source.indexOf(begin)+begin.length,stop=source.indexOf(end);
assert.ok(start>=begin.length&&stop>start&&source.lastIndexOf(begin)===start-begin.length&&source.lastIndexOf(end)===stop);
const data=readFileSync(at('menu.json'),'utf8').trim();
const catalog=JSON.parse(data);
assert.equal(catalog.length,3);
const names=new Set();
for(const courses of catalog){
 assert.ok(courses.length>0);
 for(const [section,items] of courses){
  assert.ok(section.trim()&&items.length>0);
  for(const [name,price,description,vegan] of items){
   assert.ok(name.trim()&&!names.has(name)&&description.trim());
   assert.ok(Number.isSafeInteger(price)&&price>=0);
   assert.ok(vegan===undefined||typeof vegan==='boolean');
   names.add(name);
  }
 }
}
const mode=process.argv[2]??'--verify';
const updated=source.slice(0,start)+data.replaceAll('<','\\u003c')+source.slice(stop);
if(mode==='--write'){
 writeFileSync(file,gzipSync(Buffer.from(updated),{level:9}));
}else if(mode==='--preview'){
 writeFileSync(at('Serengeti-Preview.html'),updated);
}else{
 assert.equal(mode,'--verify');
 assert.deepEqual(JSON.parse(source.slice(start,stop)),catalog);
}
console.log(names.size,'items');
for(const name of ['Serengeti.pack','Serengeti_H264.mp4']){
 const bytes=readFileSync(at(name));
 console.log(name,bytes.length,createHash('sha256').update(bytes).digest('hex'));
}
