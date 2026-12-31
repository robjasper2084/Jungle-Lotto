import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const sharp=createRequire(import.meta.url)('sharp');
const [work,out]=process.argv.slice(2);
const maps=[],parts=[];
for(const name of readdirSync(join(work,'maps')).sort()){
 const input=readFileSync(join(work,'maps',name));
 const data=await sharp(input).webp({quality:93,effort:4,alphaQuality:100}).toBuffer();
 const {width,height}=await sharp(data).metadata();
 maps.push({name,bytes:data.length,mime:'image/webp',width,height});
 parts.push(data);
 console.log(name,width,height,data.length);
}
const header=Buffer.from(JSON.stringify(maps)),size=Buffer.alloc(4);
size.writeUInt32LE(header.length);
const pack=Buffer.concat([size,header,Buffer.alloc(-header.length&3),...parts]);
writeFileSync(join(out,'textures.bin'),pack);
console.log('Textures',maps.length,pack.length);
