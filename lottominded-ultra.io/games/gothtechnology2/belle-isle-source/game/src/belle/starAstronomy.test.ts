import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from './data/nakedEyeStars.json' with {type:'json'};
import reference from './fixtures/astronomy/usno-star-reference-cases.json' with {type:'json'};
import {julianDate,localSiderealRadians,writeEquatorialToWorld,starHorizontal,starJ2000Vector,STAR_EPOCH_MS} from './starAstronomy.ts';
const DEG=Math.PI/180;
const references=catalog.metadata.referenceStars;
test('catalog has all pinned naked-eye entries, real colors and nonduplicated IDs',()=>{
 assert.equal(catalog.stars.length,8920);assert.equal(new Set(catalog.stars.map(s=>s[0])).size,8920);
 assert.equal(catalog.metadata.license,'CC-BY-SA-4.0');
 let noColor=0;
 for(const s of catalog.stars){assert.equal(s.length,10);assert(s[0]!==0);assert(s[1]!>=0&&s[1]!<24);assert(Math.abs(s[2]!)<=90);assert(s[3]!<=6.5);assert(s.every((v,i)=>i===4&&v===null||typeof v==='number'&&Number.isFinite(v)));if(s[4]===null){noColor++;assert.deepEqual(s.slice(7),[1,1,1]);}assert(Math.abs(s[7]!*87098/409605+s[8]!*175762/245763+s[9]!*12673/175545-1)<1e-10);}
 assert.equal(noColor,40);
 for(const name of ['Betelgeuse','Rigel','Bellatrix','Alnilam','Alnitak','Mintaka','Saiph','Dubhe','Merak','Phecda','Megrez','Alioth','Mizar','Alkaid','Schedar','Caph','Cih','Ruchbah','Segin','Polaris'])assert(name in references);
});
test('Julian epoch and sidereal rotation agree with independent USNO time',()=>{
 assert.equal(julianDate(STAR_EPOCH_MS),2451545);
 const time=Date.parse('2026-12-12T05:00:00Z');
 const gmst=(10+23/60+39.4868/3600)*15*DEG;
 assert(Math.abs(localSiderealRadians(time,0)-gmst)<.001*DEG);
 const lmst=(4+51/60+43.0868/3600)*15*DEG;
 assert(Math.abs(localSiderealRadians(time,-82.985)-lmst)<.001*DEG);
});
test('equatorial transform preserves directions, handedness and true compass axes',()=>{
 const longitude=-((localSiderealRadians(STAR_EPOCH_MS,0)/DEG+180)%360-180);
 const zenith=starHorizontal(0,0,STAR_EPOCH_MS,0,longitude),east=starHorizontal(6,0,STAR_EPOCH_MS,0,longitude),west=starHorizontal(18,0,STAR_EPOCH_MS,0,longitude),pole=starHorizontal(0,90,STAR_EPOCH_MS,42.34,longitude);
 assert(zenith.up>.999999999);assert(east.east>.999999999);assert(west.east<-.999999999);assert(pole.south<0);assert(Math.abs(pole.altitudeDeg-42.34)<1e-10);
 for(const latitude of [-90,-42.34,0,42.34,90]){
  const m=writeEquatorialToWorld(Date.parse('2026-12-12T05:00:00Z'),latitude,-82.985,new Float64Array(9));
  for(let c=0;c<3;c++)assert(Math.abs(Math.hypot(m[c*3],m[c*3+1],m[c*3+2])-1)<1e-12);
  const det=m[0]*(m[4]*m[8]-m[7]*m[5])-m[3]*(m[1]*m[8]-m[7]*m[2])+m[6]*(m[1]*m[5]-m[4]*m[2]);assert(Math.abs(det-1)<1e-12);
 }
 assert.throws(()=>writeEquatorialToWorld(NaN,42,-83,[]),RangeError);
});
test('proper motion stays finite near both celestial poles and does not alter angular scales',()=>{
 for(const dec of [-90,-89.999,0,89.999,90]){const v=starJ2000Vector(6,dec,1000,-500,26);assert(v.every(Number.isFinite));assert(Math.abs(Math.hypot(...v)-1)<1e-12);}
 const before=starJ2000Vector(0,0),after=starJ2000Vector(0,0,1000,0,1);assert(Math.abs(Math.acos(before[0]*after[0])/(DEG/3600)-1)<.0001);
});
for(const date of reference.cases)test(`actual USNO star directions: ${date.isoInstant}`,()=>{
 for(const star of date.stars){
  const id=references[star.name as keyof typeof references].hygId,row=catalog.stars.find(s=>s[0]===id)!;
  const result=starHorizontal(row[1]!,row[2]!,Date.parse(date.isoInstant),date.latitudeDegrees,date.longitudeDegrees,row[5]!,row[6]!);
  const alt=star.altitudeDegrees*DEG,az=star.azimuthDegrees*DEG;
  const dot=result.east*Math.cos(alt)*Math.sin(az)+result.up*Math.sin(alt)-result.south*Math.cos(alt)*Math.cos(az);
  const separation=Math.acos(Math.max(-1,Math.min(1,dot)))/DEG;
  assert(separation<.02,`${star.name}: ${separation} degrees from independent USNO reference`);
 }
});
test('constellation separation is preserved by the date/observer rotation',()=>{
 const vectors=['Betelgeuse','Rigel','Bellatrix','Alnilam','Dubhe','Alioth','Schedar','Caph'].map(name=>{const row=catalog.stars.find(s=>s[0]===references[name as keyof typeof references].hygId)!;return starJ2000Vector(row[1]!,row[2]!);});
 const matrix=writeEquatorialToWorld(Date.parse('2026-12-12T05:00:00Z'),42.3468,-83.00175,new Float64Array(9));
 const rotate=(v:number[])=>[0,1,2].map(i=>matrix[i]*v[0]+matrix[i+3]*v[1]+matrix[i+6]*v[2]);
 for(let i=1;i<vectors.length;i++){const a=vectors[0],b=vectors[i],r=rotate(a),s=rotate(b);assert(Math.abs(a.reduce((n,x,k)=>n+x*b[k],0)-r.reduce((n,x,k)=>n+x*s[k],0))<1e-12);}
});
