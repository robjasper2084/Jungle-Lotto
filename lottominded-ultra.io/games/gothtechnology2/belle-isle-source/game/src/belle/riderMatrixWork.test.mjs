import test from 'node:test';
import './heroRun.test.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ContactVertices} from '../../runtime/ride-core/src/contactVertices.ts';

const game=fileURLToPath(new URL('../../',import.meta.url));
// Keep the previous eager propagation as an independent behavior oracle. The
// rest of apply() is shared so the comparison exercises its real IK, contacts,
// animation transitions and public world queries, not a simplified pose model.
const eagerRotation=`function rotateWorld(bone:T.Object3D|undefined,axis:T.Vector3,angle:number){if(!bone)return;const w=bone.getWorldQuaternion(q()).premultiply(q().setFromAxisAngle(axis,angle));bone.quaternion.copy(bone.parent!.getWorldQuaternion(q()).invert().multiply(w));bone.updateWorldMatrix(false,true);}\n`;
const eagerCamera="  if(this.carried.visible){hero.updateWorldMatrix(true,true);const hand=hero.getObjectByName('RightHand')??hero.getObjectByName('Hand_R');if(hand){this.carried.position.copy(hand.getWorldPosition(new T.Vector3()));this.carried.quaternion.copy(hero.getWorldQuaternion(new T.Quaternion()));this.carried.position.y-=.08;}else this.carried.visible=false;}";
async function implementation(eager){
 const outfile=path.join(game,'.test',`rider-matrix-${eager?'eager':'current'}.mjs`);
 await build({absWorkingDir:game,stdin:{contents:`export {installRiderPresentation} from './runtime/elmwood-source/src/detroit/riding/riderPresentation.ts';export {articulateEuc} from './src/belle/presentationPolicy.ts';export {UnicycleLook,unicycleLookWeight} from './src/belle/unicycleLook.ts';export {wheelPickupTiming,WHEEL_PICKUP_TOTAL} from './runtime/ride-core/src/wheelPickupTiming.ts';export {RideCore} from './runtime/ride-core/src/ridecore.ts';${eager?'':"export {observeParentReads} from './runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';"}export {ThreeRiderView} from './runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';export {createPose} from './runtime/ride-core/src/controller.ts';export {HUMAN_PROFILE} from './runtime/ride-core/src/profiles.ts';export {FallMotion,getUpPose} from './runtime/ride-core/src/fallMotion.ts';export {prepareLoadingRider,prepareOnFootRider,shoeMeasurements} from './runtime/ride-core/src/onFootRider.ts';export {Photography} from './src/belle/photography.ts';`,resolveDir:game,loader:'ts'},outfile,bundle:true,platform:'node',format:'esm',external:['three'],alias:{'@digital-static/ridecore':path.join(game,'runtime/ride-core/src/index.ts')},logLevel:'error',plugins:[{name:'rig-verification',setup(b){
  // Browser-only cosmetic images/CSS are not needed for transform verification.
  b.onResolve({filter:/\.(?:css|webp)(?:\?.*)?$/},args=>({path:args.path,namespace:'test-browser-assets'}));
  b.onLoad({filter:/.*/,namespace:'test-browser-assets'},()=>({contents:'export default "";',loader:'js'}));
  const measurements="\nexport function shoeMeasurements(h){const {bottom,legs}=rigs.get(h);return [bottom,...legs.map(l=>[l.strideX,l.sole])];}";
  // Capture the actual parent quaternion at its point of use, before invert()
  // mutates it. Keep the eager getter as the independent reference and check
  // query count, order, values and hierarchy work with the same tolerances.
  if(!eager)b.onLoad({filter:/threeRiderView\.ts$/},async args=>{
   const source=await fs.readFile(args.path,'utf8'),read='readUpdatedWorldQuaternion(bone.parent!)';
   assert.equal(source.split(read).length,2);
   const observer='let logParent; export function observeParentReads(fn){logParent=fn;} function recordParent(bone,value){logParent?.(bone,value);return value;}';
   return {contents:source.replace(read,'recordParent(bone.parent!,'+read+')')+'\n'+observer,loader:'ts'};
  });
  if(!eager)b.onLoad({filter:/onFootRider\.ts$/},async args=>({contents:await fs.readFile(args.path,'utf8')+measurements,loader:'ts'}));
  if(eager)b.onLoad({filter:/(?:threeRiderView|photography|onFootRider)\.ts$/},async args=>{
   let source=await fs.readFile(args.path,'utf8');
   if(args.path.endsWith('threeRiderView.ts')){const start=source.indexOf('function rotateWorld('),end=source.indexOf('function prepare(',start);assert(start>=0&&end>start);source=source.slice(0,start)+eagerRotation+source.slice(end);}
   else if(args.path.endsWith('onFootRider.ts')){
    const scan='m.getVertexPosition(i,vertex).applyMatrix4(m.matrixWorld).applyMatrix4(worldToRig);';assert(source.includes(scan));source+=measurements;
    source=source.replace(' h.root.updateWorldMatrix(true,false);\n','').replace(scan,'h.root.worldToLocal(m.getVertexPosition(i,vertex).applyMatrix4(m.matrixWorld));');
   }else{const expression=/^  if\(this\.carried\.visible\)\{.*\}$/m;assert(expression.test(source));source=source.replace(expression,eagerCamera);}
   return{contents:source,loader:'ts'};
  });
 }}]});
 return import(pathToFileURL(outfile).href);
}
// Load the exact shipped geometry, skin, hierarchy and clips. Removing texture
// references only in this fixture avoids needing a DOM image decoder in Node.
async function asset(relative){
 const bytes=await fs.readFile(path.join(game,'public',relative)),length=bytes.readUInt32LE(12),data=JSON.parse(bytes.subarray(20,20+length).toString());
 data.materials=(data.materials??[]).map(m=>({name:m.name}));
 const json=Buffer.from(JSON.stringify(data)),padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
 const binary=bytes.subarray(20+length),output=Buffer.alloc(20+padded.length+binary.length);
 output.write('glTF');output.writeUInt32LE(2,4);output.writeUInt32LE(output.length,8);output.writeUInt32LE(padded.length,12);output.writeUInt32LE(0x4e4f534a,16);padded.copy(output,20);binary.copy(output,20+padded.length);
 return new GLTFLoader().parseAsync(output.buffer.slice(output.byteOffset,output.byteOffset+output.byteLength),'');
}
const [current,eager,rider,wheel]=await Promise.all([implementation(false),implementation(true),asset('exports/rigged-heroes/DS_Armored_Rider_01.glb'),asset('exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb')]);
const terrain={sampleGround(x,z,out){out.height=2+x*.001+z*.002;out.normal={x:-.001,y:1,z:-.002};out.surface='pavement';out.offCourse=false;return out;},raycastObstacle(){return null;}};
function browserFixture(){
 let now=2000,reduced=false;
 const globals=new Map(['window','document','matchMedia'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),clock=Object.getOwnPropertyDescriptor(performance,'now'),load=T.TextureLoader.prototype.loadAsync;
 Object.assign(globalThis,{window:new EventTarget(),document:{documentElement:{dataset:{}}},matchMedia:()=>Object.assign(new EventTarget(),{matches:reduced})});
 Object.defineProperty(performance,'now',{configurable:true,value:()=>now});T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 return{step(){now+=1000/60;},reduced(value){reduced=value;},restore(){for(const [k,d]of globals)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;T.TextureLoader.prototype.loadAsync=load;}};
}
function actor(api){const view=new api.ThreeRiderView(rider,wheel,terrain,{...api.HUMAN_PROFILE,id:'DS_Armored_Rider_01'});const scene=new T.Scene();scene.add(view.root);return view;}

test('contact vertex probes preserve exact shipped rider samples after the pose moves',()=>{
 const browser=browserFixture();
 let view;
 try{
  view=actor(current);
  const meshes=[];
  view.rider.traverse(mesh=>{if(mesh.isSkinnedMesh)meshes.push(mesh);});
  assert(meshes.length>0);
  const probe=new ContactVertices();
  const expected=new T.Vector3(),actual=new T.Vector3();
  for(const [label,pose] of cases().filter((_,i)=>i%17===0)){
   browser.step();
   view.apply({...pose});
   view.root.parent.updateMatrixWorld(true);
   for(const mesh of meshes){
    probe.setMesh(mesh);
    const vertices=mesh.geometry.attributes.position.count;
    for(let i=0;i<vertices;i+=Math.max(1,Math.floor(vertices/64))){
     mesh.getVertexPosition(i,expected).applyMatrix4(mesh.matrixWorld);
     assert.deepEqual(probe.point(i,actual).toArray(),expected.toArray(),label+' '+mesh.name+' vertex '+i);
    }
   }
  }
 }finally{view?.dispose();browser.restore();}
});
function pose(overrides={}){return{...current.createPose(),x:464.05,y:4.225,z:880.67,headingY:.6,...overrides};}
function cases(){
 const rows=[['idle',pose()]];
 for(let i=0;i<16;i++){const f=i/15,s=Math.sin(f*Math.PI*2);rows.push(['ride '+i,pose({x:464+i*.13,z:880+i*.2,headingY:.6+f,speed:3+f*14,rollAngle:s*.42,riderRoll:s*.27,riderPitch:s*.3,brakeAmount:f>.7?.75:0,groundRoll:s*.06,wheelPitch:s*.02,wheelSpin:i*.7,bodyBob:s*.006,crouch:f>.4&&f<.6?.8:0,turnIntent:s,riderTurnTwist:s*.2,riderLookYaw:s*.3,stopFoot:i===0?.7:0})]);}
 rows.push(['natural motion',pose({speed:12,naturalMotion:1,bodyDrop:.14,bodyPitch:.31,bodyLateral:.03,bodyHipTilt:.04,bodyHipYaw:.07,bodyChestRoll:.04,bodyHeadRoll:.12,bodyTwist:.15,bodyLook:.2,shoulderL:.07,shoulderR:-.1,handLX:.09,handRX:-.07,handLY:.15,handRY:.2,handLZ:.1,handRZ:.12,armBank:.05,armSwing:.08})]);
 rows.push(['reverse',pose({speed:-3,reverseBlend:1,riderLookYaw:.7})],['takeoff',pose({speed:8,takeoffExtension:.8})],['airborne',pose({speed:8,airBlend:1,airHeight:1.1,crouch:.35})],['landing',pose({speed:7,landingCompression:.9,landingAnticipation:.7})]);
 for(let i=0;i<5;i++)rows.push(['dismount '+i,pose({footMode:1,footBlend:i/4,footTime:i/10,parkX:464,parkY:4.2,parkZ:880,parkHeading:.6})]);
 for(const [name,extra]of [['walk',{speed:2}],['run',{speed:5.4}],['crouch',{speed:1.1,footCrouch:1}],['prone',{speed:.7,footProne:1}],['evade',{speed:2,footEvade:.4,footEvadeDir:-1}],['vault',{speed:1.8,footVault:.4}],['jump',{speed:2,footJump:1,airHeight:.5,airBlend:1}]])for(let i=0;i<4;i++)rows.push([name+' '+i,pose({footMode:2,footBlend:1,footPhase:(i+.25)/4,footCycle:2+i/4,footTime:2+i/4,velocityX:.7,velocityZ:1.4,parkX:463,parkY:4.2,parkZ:879,parkHeading:.6,...extra})]);
 for(let i=0;i<7;i++)rows.push(['mount '+i,pose({footMode:3,footBlend:1-i/6,footMountTime:i*.4,footTime:5+i*.4,parkX:464,parkY:4.2,parkZ:880,parkHeading:.6})]);
 for(const side of [-1,1]){
  const initial=pose({speed:12,rollAngle:side*.38,naturalMotion:1}),fall=new current.FallMotion(initial,'obstacle'),rest={...initial};
  for(let i=0;i<=8;i++){const p={...initial};fall.sample(fall.settleTime*i/8,p);rows.push(['fall '+side+' '+i,p]);Object.assign(rest,p);}
  for(let i=1;i<=6;i++){const p={...rest};current.getUpPose(rest,i/6,p,i%2===0);rows.push(['recover '+side+' '+i,p]);}
 }
 rows.push(['recovered reset',pose({crashForward:1,wheelCrashLateral:.5})],['repeated reset',pose()]);
 return rows;
}
function near(a,b,label,tolerance=1e-10){assert.equal(a.length,b.length,label);for(let i=0;i<a.length;i++)assert(Number.isFinite(a[i])&&Number.isFinite(b[i])&&Math.abs(a[i]-b[i])<=tolerance,`${label} [${i}]: ${a[i]} != ${b[i]}`);}
function nodes(root){const result=[];root.traverse(o=>result.push(o));return result;}
function compareActors(a,b,label){
 const left=nodes(a.root),right=nodes(b.root);assert.equal(left.length,right.length);
 for(let i=0;i<left.length;i++){const x=left[i],y=right[i],name=label+' '+x.name;assert.equal(x.name,y.name);assert.equal(x.visible,y.visible,name);near([...x.position,...x.quaternion,...x.scale],[...y.position,...y.quaternion,...y.scale],name+' local');near(x.matrixWorld.elements,y.matrixWorld.elements,name+' published world');}
 // Publish finger poses exactly as the renderer does, then compare every skin
 // matrix and sampled deformed vertices, including the added garment hardware.
 a.root.updateMatrixWorld(true);b.root.updateMatrixWorld(true);
 for(let i=0;i<left.length;i++){const x=left[i],y=right[i];if(!x.isSkinnedMesh)continue;x.skeleton.update();y.skeleton.update();near(x.skeleton.boneMatrices,y.skeleton.boneMatrices,label+' skin '+x.name,1e-6);const count=x.geometry.attributes.position.count;assert.equal(count,y.geometry.attributes.position.count);for(let j=0;j<count;j+=Math.max(1,Math.floor(count/64)))near(x.getVertexPosition(j,new T.Vector3()).applyMatrix4(x.matrixWorld).toArray(),y.getVertexPosition(j,new T.Vector3()).applyMatrix4(y.matrixWorld).toArray(),label+' vertex '+x.name+' '+j);}
}
function audit(action){
 // Compare every ancestor-aware world getter at the moment of use. The old
 // per-vertex worldToLocal calls are replaced by equivalent matrix arithmetic;
 // all their vertex results are checked separately below.
 const original=T.Object3D.prototype.updateMatrix,methods=['getWorldPosition','getWorldQuaternion','getWorldScale','localToWorld'],saved=new Map(),queries=[];let visits=0;
 T.Object3D.prototype.updateMatrix=function(){visits++;return original.call(this);};
 for(const key of methods){const fn=T.Object3D.prototype[key];saved.set(key,fn);T.Object3D.prototype[key]=function(...args){const result=fn.apply(this,args);queries.push([key,this.name,result.toArray()]);return result;};}
 current.observeParentReads((bone,value)=>queries.push(['getWorldQuaternion',bone.name,value.toArray()]));
 try{action();return{visits,queries};}finally{current.observeParentReads(undefined);T.Object3D.prototype.updateMatrix=original;for(const [key,fn]of saved)T.Object3D.prototype[key]=fn;}
}
function compareQueries(a,b,label){assert.equal(a.length,b.length,label+' getter count');for(let i=0;i<a.length;i++){assert.deepEqual(a[i].slice(0,2),b[i].slice(0,2),label+' getter order');near(a[i][2],b[i][2],label+' getter '+i+' '+a[i][0]+' '+a[i][1]);}}
test('deferred rider propagation preserves shipped rig poses, skinning and intermediate world queries',()=>{
 const browser=browserFixture();let a,b;
 try{
  a=actor(current);b=actor(eager);const rows=cases(),steadyRiding={frames:0,eager:0,deferred:0};let before=0,after=0;
  for(const reduced of [false,true]){browser.reduced(reduced);for(const [label,p]of rows){browser.step();const x=audit(()=>a.apply({...p})),y=audit(()=>b.apply({...p}));compareQueries(x.queries,y.queries,label);compareActors(a,b,label);assert(y.visits-x.visits>=500,label+' avoids repeated descendant work');before+=y.visits;after+=x.visits;if(reduced&&label.startsWith('ride ')){steadyRiding.frames++;steadyRiding.eager+=y.visits;steadyRiding.deferred+=x.visits;}}}
  console.log(JSON.stringify({measurement:'rider matrix compositions including cold fit',frames:rows.length*2,eager:before,deferred:after,reduction:1-after/before,steadyRiding}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
test('cached fitting inverse preserves every shipped rider vertex and removes repeated root updates',()=>{
 const browser=browserFixture();let a,b;
 try{
  a=actor(current);b=actor(eager);let vertices=0;
  // Nonidentity ancestors ensure the cached transform is genuinely world to
  // root; check every mesh vertex, including cosmetics and fitted hardware.
  a.root.parent.position.set(3,.1,-4);a.root.parent.rotation.y=.2;a.root.position.set(464,4.2,880);a.root.rotation.y=.6;a.root.parent.updateMatrixWorld(true);
  a.root.updateWorldMatrix(true,false);const inverse=a.root.matrixWorld.clone().invert();
  a.rider.traverse(m=>{if(!m.isMesh)return;for(let i=0;i<m.geometry.attributes.position.count;i++){const world=m.getVertexPosition(i,new T.Vector3()).applyMatrix4(m.matrixWorld);assert.deepEqual(world.clone().applyMatrix4(inverse).toArray(),a.root.worldToLocal(world.clone()).toArray(),m.name+' vertex '+i);vertices++;}});
  a.root.parent.position.set(0,0,0);a.root.parent.rotation.set(0,0,0);a.root.position.set(0,0,0);a.root.rotation.set(0,0,0);a.root.parent.updateMatrixWorld(true);
  const x=audit(()=>current.prepareOnFootRider(a)),y=audit(()=>eager.prepareOnFootRider(b));compareQueries(x.queries,y.queries,'cold fit');compareActors(a,b,'cold fit');assert(x.visits<y.visits*.1,'one fitting inverse avoids per-vertex ancestor work');
  console.log(JSON.stringify({measurement:'cold rig fitting matrix compositions',vertices,eager:y.visits,cached:x.visits,reduction:1-x.visits/y.visits}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
test('sliced tablet fit skins once and matches the original contact points and poses',async t=>{
 const browser=browserFixture();let a,b;
 try{
  a=actor(current);b=actor(current);
  for(const rig of [a,b]){
   rig.root.position.set(464,4.2,880);rig.root.rotation.y=.6;
   rig.root.parent.updateMatrixWorld(true);
  }
  let reads=0,vertices=0;
  a.rider.traverse(m=>{
   if(!m.isMesh)return;
   vertices+=m.geometry.attributes.position.count;
   const read=m.getVertexPosition;
   m.getVertexPosition=function(...args){reads++;return read.apply(this,args);};
  });
  current.prepareOnFootRider(b);
  let ticks=0,time=0;
  const clock=t.mock.method(performance,'now',()=>time+=10);
  try{await current.prepareLoadingRider(a,async()=>{ticks++;});}finally{clock.mock.restore();}
  assert.equal(reads,vertices);assert(ticks>1);
  assert.deepEqual(current.shoeMeasurements(a),current.shoeMeasurements(b));
  compareActors(a,b,'pose restored after sliced fit');
  for(const [label,p] of cases().filter(([,p])=>p.footBlend>0)){
   browser.step();a.apply({...p});b.apply({...p});compareActors(a,b,label+' after sliced fit');
  }
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
function photo(api){const value=Object.create(api.Photography.prototype);Object.assign(value,{capture:{active:false,finder:false,update(){}},rig:new T.Group(),carried:new T.Group()});return value;}
test('carried camera reads current hand/hero transforms without visiting unrelated descendants',()=>{
 const browser=browserFixture();let a,b;
 try{
  a=actor(current);b=actor(eager);const pa=photo(current),pb=photo(eager),camera=new T.PerspectiveCamera();let before=0,after=0;
  for(const [label,p]of cases().filter((_,i)=>i%7===0)){
   browser.step();a.apply({...p});b.apply({...p});
   // Simulate edits since the last renderer traversal, including an ancestor.
   for(const view of [a,b]){view.root.parent.position.set(3,.1,-4);view.root.parent.rotation.y=.2;view.rider.getObjectByName('RightHand').rotation.x+=.03;}
   const x=audit(()=>pa.update(camera,true,a.rider,1000)),y=audit(()=>pb.update(camera,true,b.rider,1000));before+=y.visits;after+=x.visits;compareQueries(x.queries,y.queries,label+' camera');near(pa.carried.position.toArray(),pb.carried.position.toArray(),label+' camera position');near(pa.carried.quaternion.toArray(),pb.carried.quaternion.toArray(),label+' camera rotation');assert.equal(pa.carried.visible,pb.carried.visible);
   // Camera attachment only promises its queried transforms immediately. The
   // normal scene traversal publishes the other descendants before rendering.
   a.root.parent.updateMatrixWorld(true);b.root.parent.updateMatrixWorld(true);compareActors(a,b,label+' after render traversal');
  }
  assert(after<before*.35,`camera matrix compositions: ${before} -> ${after}`);
  for(const available of [false,true])for(const visible of [false,true]){a.root.visible=b.root.visible=visible;pa.update(camera,available,a.rider,1000);pb.update(camera,available,b.rider,1000);assert.equal(pa.carried.visible,pb.carried.visible);assert.equal(pa.carried.visible,available&&visible);}
  for(const name of ['Hand_R','missing']){const hero=new T.Group(),hand=new T.Bone();hand.name=name;hand.position.set(.1,1.2,.2);hero.add(hand);pa.update(camera,true,hero,1000);pb.update(camera,true,hero,1000);assert.equal(pa.carried.visible,name==='Hand_R');assert.equal(pa.carried.visible,pb.carried.visible);near(pa.carried.position.toArray(),pb.carried.position.toArray(),'fallback hand');}
  console.log(JSON.stringify({measurement:'carried camera matrix compositions',eager:before,deferred:after,reduction:1-after/before}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
test('optional Linux CPU proxy for the shipped rider pose update',{skip:process.env.BELLE_RENDER_BENCHMARK!=='1'},()=>{
 const browser=browserFixture();let a,b;
 try{
  a=actor(current);b=actor(eager);const rows=cases().filter(([name])=>name.startsWith('ride ')).map(([,p])=>p),iterations=512,before=[],after=[];
  const run=view=>{const start=process.hrtime.bigint();for(let i=0;i<iterations;i++){browser.step();view.apply(rows[i%rows.length]);}return Number(process.hrtime.bigint()-start)/1e6/iterations;};
  run(a);run(b);
  for(let i=0;i<9;i++){if(i%2){before.push(run(b));after.push(run(a));}else{after.push(run(a));before.push(run(b));}}
  const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
  console.log(JSON.stringify({measurement:'Linux Node CPU proxy; not iPad or GPU timing',iterationsPerRound:iterations,rounds:before.length,eagerMsPerApply:median(before),deferredMsPerApply:median(after),eagerRounds:before,deferredRounds:after}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
test('optional Linux CPU proxy for cold rig fitting',{skip:process.env.BELLE_RENDER_BENCHMARK!=='1'},()=>{
 const browser=browserFixture(),before=[],after=[];
 try{
  const run=api=>{const view=actor(api);try{const start=process.hrtime.bigint();api.prepareOnFootRider(view);return Number(process.hrtime.bigint()-start)/1e6;}finally{view.dispose();}};
  run(current);run(eager);
  for(let i=0;i<7;i++){if(i%2){before.push(run(eager));after.push(run(current));}else{after.push(run(current));before.push(run(eager));}}
  const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
  console.log(JSON.stringify({measurement:'Linux Node cold fitting CPU proxy; not iPad timing',rounds:before.length,eagerMs:median(before),cachedMs:median(after),eagerRounds:before,cachedRounds:after}));
 }finally{browser.restore();}
});

test('downward aim follows the real EUC and shows the skinned boots only while mounted',()=>{
 const browser=browserFixture(),hero=actor(current),look=new current.UnicycleLook(hero);
 try{
  const p=pose({speed:12});
  assert.equal(current.unicycleLookWeight(true,p,.53),0);
  assert.equal(current.unicycleLookWeight(false,p,1.1),0);
  for(const extra of [{footMode:1},{footMode:2},{footMode:3},{footBlend:.2},{crashMotion:1},{crashBlend:.7}])
   assert.equal(current.unicycleLookWeight(true,{...p,...extra},1.1),0);
  assert(current.unicycleLookWeight(true,p,.81)>.4&&current.unicycleLookWeight(true,p,.81)<.6);
  const weight=current.unicycleLookWeight(true,p,1.1);
  assert.equal(weight,1);
  assert(look.legs.children.length>0);
  for(const rollAngle of [-.42,0,.42]){
   const ride={...p,rollAngle,riderRoll:rollAngle*.62};
   hero.apply(ride);
   const neck=hero.neck.quaternion.clone().normalize(),head=hero.head.quaternion.clone().normalize();
   look.aim(hero,weight,true);
   hero.root.updateMatrixWorld(true);
   assert(look.legs.visible);
   const bend=bone=>bone.quaternion.clone().normalize();
   assert(neck.angleTo(bend(hero.neck))>.35&&neck.angleTo(bend(hero.neck))<.56);
   assert(head.angleTo(bend(hero.head))>.25&&head.angleTo(bend(hero.head))<.41);
   const eye=new T.Vector3(p.x,p.y+1.8,p.z),forward=new T.Vector3(Math.sin(p.headingY),0,Math.cos(p.headingY));
   const aim=eye.clone().addScaledVector(forward,15);aim.y-=Math.tan(1.1)*15;
   look.frame(eye,aim,forward,weight);
   for(const aspect of [9/16,16/9]){
    const camera=new T.PerspectiveCamera(60,aspect,.05,100);
    camera.position.copy(eye);look.orient(camera,aim,forward,weight);camera.updateMatrixWorld(true);
    assert(new T.Vector3(0,1,0).applyQuaternion(camera.quaternion).dot(forward)>.90);
    assert.deepEqual(camera.up.toArray(),[0,1,0]);
    for(const o of [hero.vehicle.getObjectByName('Upper_Chassis'),...hero.legs.map(l=>l.foot)]){
     const point=o.getWorldPosition(new T.Vector3()).project(camera);
     assert(Math.abs(point.x)<1&&Math.abs(point.y)<1&&Math.abs(point.z)<1,o.name+' must be in frame');
    }
   }
   const feet=new Set();
   for(const mesh of look.legs.children){
    const {skinIndex,skinWeight}=mesh.geometry.attributes;
    for(const i of mesh.geometry.index.array){
     for(let k=0;k<4;k++)if(skinWeight.getComponent(i,k)>.5){
      const name=mesh.skeleton.bones[skinIndex.getComponent(i,k)].name;
      assert(!/Head|Spine|Hand/.test(name));
      if(/Foot$/.test(name))feet.add(name);
     }
    }
   }
   assert.deepEqual(feet,new Set(['LeftFoot','RightFoot']));
   hero.apply(ride);look.aim(hero,0,true);
   assert(!look.legs.visible&&neck.angleTo(bend(hero.neck))<1e-6&&head.angleTo(bend(hero.head))<1e-6);
   look.aim(hero,weight,false);assert(!look.legs.visible);
  }
 }finally{hero.dispose();browser.restore();}
});

test('the first look-down frame replaces the preceding shadow pose once, including after a second switch',()=>{
 const browser=browserFixture(),hero=actor(current),look=new current.UnicycleLook(hero);
 try{
  const palettes=new Set(look.legs.children.map(m=>m.skeleton));
  assert(palettes.size>0);
  for(const z of [4,16]){
   hero.apply(pose({z:z-2}));
   for(const s of palettes)s.update();
   look.aim(hero,0,false);
   hero.apply(pose({speed:12,z}));
   const versions=new Map();
   for(const s of palettes){
    if(!s.boneTexture)s.computeBoneTexture();
    versions.set(s,s.boneTexture.version);
   }
   look.aim(hero,1,true);
   for(const s of palettes){
    const i=s.bones.findIndex(b=>b.name==='LeftFoot');
    assert(i>=0);
    const matrix=new T.Matrix4().multiplyMatrices(s.bones[i].matrixWorld,s.boneInverses[i]);
    assert.deepEqual(s.boneMatrices.slice(i*16,i*16+16),Float32Array.from(matrix.elements));
    assert.equal(s.boneTexture.version,versions.get(s)+1);
   }
   hero.apply(pose({speed:12,z:z+.2}));
   look.aim(hero,1,true);
   for(const s of palettes)assert.equal(s.boneTexture.version,versions.get(s)+1);
  }
 }finally{hero.dispose();browser.restore();}
});

function assertCarryGrip(hero){
 const grip=new T.Box3().setFromObject(hero.vehicle.getObjectByName('CarryHandle_Grip'),true).getCenter(new T.Vector3());
 const wrist=hero.arms[1].foot.getWorldPosition(new T.Vector3());
 const knuckle=hero.rider.getObjectByName('RightHandMiddle1').getWorldPosition(new T.Vector3());
 assert(knuckle.distanceTo(grip)<.025,'fingers lost the carry handle');
 assert(Math.abs(wrist.distanceTo(grip)-wrist.distanceTo(knuckle))<.006,'wrist must stay one palm length behind the handle');
}

test('pickup loads the handle, routes the first boot around the case and stabilizes on both pedals',()=>{
 const browser=browserFixture(),hero=actor(current);
 try{
  current.prepareOnFootRider(hero);
  for(const reduced of [false,true])for(const side of [-1,1]){
   document.documentElement.dataset.reducedMotion=String(reduced);
   const core=new current.RideCore(terrain,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
   core.advance(1/60,{dismount:true,instantDismount:true});core.advance(1/60,{});
   // Mirror the arrival side while retaining the controller's true parking point.
   let gripFrames=0,crossing=0,onPedal=false;
   for(let frame=0;frame<=114;frame++){
    const time=frame/60,timing=current.wheelPickupTiming(time);
    const x=side*(.30+(.68-.30)*(1-timing.approach))*(1-timing.mount);
    const p={...core.current,x,headingY:-side*Math.PI/2*timing.approach*(1-timing.mount),
     footMode:3,footMountTime:time,footTime:1+time,footBlend:1-timing.mount};
    hero.apply(p);
    const ankle=i=>hero.legs[i].foot.getWorldPosition(new T.Vector3());
    if(timing.grip>.999){
     assertCarryGrip(hero);
     assert(Math.min(ankle(0).y,ankle(1).y)<2.16);
     gripFrames++;
    }
    if(timing.mount>0){
     const first=ankle(side>0?1:0),other=ankle(side>0?0:1);
     if(Math.abs(first.x)<.12){assert(first.z<-.33,'boot cuts through the wheel');crossing++;}
     if(first.y>2.38&&other.y<2.18)onPedal=true;
    }
    assert.equal(p.parkX,0);assert.equal(p.parkZ,0);
   }
   assert(gripFrames>20&&crossing>0&&onPedal);
   assert(hero.legs.every((l,i)=>l.foot.getWorldPosition(new T.Vector3()).distanceTo(hero.footTarget(i,core.current))<.02));
  }
 }finally{hero.dispose();browser.restore();}
});

test('dismount catches the rider on either side without twisting the trailing ankle through the case',()=>{
 const browser=browserFixture(),hero=actor(current);
 try{
  current.prepareOnFootRider(hero);
  const rest=hero.legs.map(l=>l.foot.quaternion.clone());
  for(const reduced of [false,true])for(const side of [-1,1]){
   document.documentElement.dataset.reducedMotion=String(reduced);
   const core=new current.RideCore(terrain,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
   let crossings=0,previous;
   for(let i=0;i<66;i++){
    core.advance(1/120,{dismount:i===0});
    const p=core.current;
    hero.apply({...p,x:p.x*side});
    if(p.footMode!==1)continue;
    const ankle=hero.legs[side>0?1:0].foot.getWorldPosition(new T.Vector3());
    if(Math.abs(ankle.x)<.12){
     assert(ankle.z<-.33,'trailing boot cuts through the tire');
     crossings++;
    }
    hero.legs.forEach((l,index)=>assert(l.foot.quaternion.angleTo(rest[index])<T.MathUtils.degToRad(36)));
    const y=hero.hips.getWorldPosition(new T.Vector3()).y;
    if(previous!==undefined)assert(Math.abs(y-previous)<.034,'pelvis dropped abruptly during the transfer');
    previous=y;
   }
   assert(crossings>0);
  }
 }finally{hero.dispose();browser.restore();}
});

test('release and contact impulses mirror, settle, and allow recovery from a partial roll',()=>{
 const browser=browserFixture(),hero=actor(current);
 try{
  for(const side of [-1,1])for(const speed of [3,16]){
   const start=pose({x:0,y:2,z:0,speed,headingY:0,rollAngle:.12*side,naturalMotion:1});
   const fall=new current.FallMotion(start,'collision'),p={...start};
   fall.sample(.15,p);
   assert(p.crashLateral*side>.025&&p.crashRelease<.4&&p.crashAxial===0);
   fall.sample(fall.contactTime+.34,p);
   assert(-side*p.crashAxial>.75&&p.crashHeadTuck>.45&&p.crashLegTuck>.7);
   const rest={...p};
   for(const f of [0,.08,.16,.34,.52,.76,.9,1]){
    current.getUpPose(rest,f,p,true);
    hero.apply(p);
    for(const {o} of hero.bones)assert(o.matrixWorld.elements.every(Number.isFinite));
    if(f>=.34)assert.equal(Math.abs(p.crashAxial),0);
   }
   const settled={...start};fall.sample(fall.settleTime,settled);
   assert(Math.abs(settled.crashAxial)<1e-6);
   assert.equal(fall.phase,'settled');
   assert.equal(p.crashBlend,0);
   assert(Math.abs(p.crashLateral)+Math.abs(p.crashForward)+Math.abs(p.wheelCrashLean)<1e-8);
  }
 }finally{hero.dispose();browser.restore();}
});

test('EUC fall sweeps use unit directions and cover raised obstacles during separation',()=>{
 for(const speed of [1,18]){
  let raised=false;
  const barrier={...terrain,raycastObstacle(o,d,range,radius){
   assert(Math.abs(Math.hypot(d.x,d.z)-1)<1e-6);
   if(o.y>3.4&&range>.38){raised=true;return .38;}
   return null;
  }};
  const core=new current.RideCore(barrier,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
  core.controller.knockOff('collision',{speed,vx:0,vz:speed});
  for(let i=0;i<180;i++){
   core.advance(1/60);
   assert(Math.hypot(core.current.crashLateral,core.current.crashForward)<=.061);
  }
  assert(raised);
 }
});

test('a fast spill returns on foot before gripping the wheel, without pulling it across the ground',()=>{
 const browser=browserFixture(),hero=actor(current);
 try{
  const core=new current.RideCore(terrain,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
  core.controller.knockOff('collision',{speed:10,vx:0,vz:10});
  for(let i=0;i<180;i++)core.advance(1/60);
  const wheelZ=core.current.wheelCrashForward;
  assert(core.current.crashForward-wheelZ>3);
  let walking=false,pickup=false;
  for(let i=0;i<360&&core.controller.crashed;i++){
   core.advance(1/60,{reset:i===0});
   const p=core.current;
   if(!core.controller.crashed)break;
   if(p.footMode===2&&p.speed>1){
    assert(!pickup&&p.velocityZ<0&&p.speed<=3.4);
    walking=true;
    hero.apply(p);
    assert(Math.abs(hero.vehicle.getWorldPosition(new T.Vector3()).z-wheelZ)<.001);
    assert(new T.Box3().setFromObject(hero.vehicle,true).min.y>=2);
   }
   if(p.footMode===3&&current.wheelPickupTiming(p.footMountTime).grip>.999){
    assert(walking);
    hero.apply(p);
    assertCarryGrip(hero);
    pickup=true;
   }
  }
  assert(walking&&pickup&&!core.controller.crashed);
  assert.equal(core.current.footMode,0);
  assert(Math.abs(core.current.z-wheelZ)<.001);
 }finally{hero.dispose();browser.restore();}
});

test('a tucked rider cannot regain the distance lost against a rail, even after a replay seek',()=>{
 const rail={...terrain,raycastObstacle(o,d,range){
  const hit=(.60-o.z)/d.z;
  return o.y>3.4&&hit>0&&hit<=range?hit:null;
 }};
 const spawn={position:{x:0,y:2,z:0},headingY:0};
 const core=new current.RideCore(rail,{spawn});
 core.controller.knockOff('collision',{speed:18,vx:0,vz:18});
 for(let i=0;i<26;i++)core.advance(1/60);
 const replay=new current.RideCore(rail,{spawn});
 replay.controller.restoreState(JSON.parse(JSON.stringify(core.controller.captureState())));
 for(let i=0;i<160;i++){
  core.advance(1/60);replay.advance(1/60);
  assert(core.current.crashForward<=.16,'shoulder remains on the near side of the rail');
  assert.equal(core.current.crashForward,replay.current.crashForward);
 }
 assert(core.current.wheelCrashForward>.7,'the wheel still passes under the high rail');
});

test('recovery rechecks the walk and mount against new obstructions and unsafe ground',()=>{
 for(const reason of ['wall','drop','mount','initial']){
  let changed=false;
  const world={...terrain,raycastObstacle(o,d,range){
    if(!changed||reason==='drop'||d.z>=0)return null;
    if(reason==='mount')return .15;
    const hit=(3-o.z)/d.z;
    return hit>=0&&hit<=range?hit:null;
   },sampleGround(x,z,out){
    terrain.sampleGround(x,z,out);
    if(changed&&reason==='drop'&&z<=3&&z>2.6)out.height-=2;
    return out;
   }};
  const core=new current.RideCore(world,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
  core.controller.knockOff('collision',{speed:10,vx:0,vz:10});
  for(let i=0;i<180;i++)core.advance(1/60);
  for(let i=0;i<810&&core.controller.crashed;i++){
   if(reason==='mount'?core.current.footMode===3:reason==='initial'||i>=160)changed=true;
   core.advance(1/120,{reset:i===0});
   if(changed&&core.controller.crashed&&reason!=='mount'){
    const p=core.current;
    assert(p.z+p.crashForward>3,reason+' must stop the return on the near side');
   }
  }
  assert(changed&&!core.controller.crashed);
  assert.equal(core.current.z,0,'recover at saved point');
  assert.equal(core.renderPose.z,0,'never interpolate through an obstruction');
  assert.equal(core.renderPose.crashForward,0);
 }
});

test('EUC falls brace with bent arms and keep the armored knees hinged and boots clear of the slope through recovery',()=>{
 const browser=browserFixture(),hero=actor(current);
 const position=bone=>bone.getWorldPosition(new T.Vector3());
 const bind=hero.legs.map(l=>l.foot.quaternion.clone());
 const degrees=T.MathUtils.radToDeg;
 try{
  current.prepareOnFootRider(hero);
  for(const [reason,speed] of [['collision',5],['sideways landing',8],['collision',-5],['hard landing',8]])for(const side of [-1,1]){
   const core=new current.RideCore(terrain,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
   core.controller.knockOff(reason,{speed:Math.abs(speed),vx:side*.22,vz:speed});
   const previous=[],armHistory=[];
   const forward=speed>0&&reason!=='sideways landing';
   let rose=false,caught=false,pushed=false;
   for(let frame=0;frame<180;frame++){
    browser.step();core.advance(1/60,{reset:frame===115});
    const p=core.current;
    hero.apply({...p});hero.root.updateMatrixWorld(true);
    if(p.crashRecovery>.8)rose=true;
    for(const [i,arm] of hero.arms.entries()){
     const label=[reason,speed,side,frame,arm.foot.name].join(' ');
     const shoulder=position(arm.upper),elbow=position(arm.knee),wrist=position(arm.foot);
     const flex=degrees(elbow.clone().sub(shoulder).angleTo(wrist.clone().sub(elbow)));
     assert(flex<133,label+' folded elbow');
     const last=armHistory[i];
     if(last){
      assert(degrees(arm.upper.quaternion.angleTo(last.upper))<45,label+' shoulder flip');
      assert(degrees(arm.knee.quaternion.angleTo(last.forearm))<55,label+' forearm flip');
      assert(degrees(arm.foot.quaternion.angleTo(last.glove))<22,label+' wrist snap');
     }
     armHistory[i]={upper:arm.upper.quaternion.clone(),forearm:arm.knee.quaternion.clone(),glove:arm.foot.quaternion.clone()};
     // Measure the contact on the shipped glove, including its fingers.
     if(forward&&(i===0?1:-1)===side){
      let gap=Infinity;
      for(const {mesh,indices} of hero.fallenSupport.limbs.get(arm.foot))for(const index of indices){
       const point=mesh.getVertexPosition(index,new T.Vector3()).applyMatrix4(mesh.matrixWorld);
       gap=Math.min(gap,point.y-terrain.sampleGround(point.x,point.z,{}).height);
      }
      assert(gap>-.01,label+' glove under ground');
      if(!p.crashRecovery&&p.crashContact>.5&&p.crashSettle<.01&&gap<.065&&flex>20)caught=true;
      if(p.crashRecovery>.115&&p.crashRecovery<.20){
       assert(gap<.08,label+' missing hand support');
       pushed=true;
      }
     }
    }
    for(const [i,leg] of hero.legs.entries()){
     const label=[reason,speed,side,frame,leg.foot.name].join(' ');
     const hip=position(leg.upper),knee=position(leg.knee),ankle=position(leg.foot);
     const boot=leg.foot.getWorldQuaternion(new T.Quaternion()),local=leg.foot.quaternion.clone();
     assert(degrees(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)))<132.01,label+' folded knee');
     assert(degrees(local.angleTo(bind[i]))<45,label+' twisted ankle');
     const last=previous[i];
     if(last){
      assert(degrees(local.angleTo(last.local))<20,label+' ankle snap');
      assert(degrees(boot.angleTo(last.boot))<35,label+' boot flip');
      assert(ankle.distanceTo(last.ankle)<.16,label+' boot jumped');
     }
     previous[i]={ankle,boot,local};
     // Check the deformed skin at the collision extrema, not just the joint.
     const probes=hero.fallenSupport.shins.get(leg.foot);
     assert(probes.length);
     for(const {mesh,indices} of probes)for(const index of indices){
      const at=mesh.getVertexPosition(index,new T.Vector3()).applyMatrix4(mesh.matrixWorld);
      assert(at.y>=terrain.sampleGround(at.x,at.z,{}).height-.01,label+' below ground');
     }
    }
   }
   assert(rose,'test must include the rise from the ground');
   if(forward)assert(caught&&pushed,'forward fall must catch and push from the same palm');
  }
 }finally{hero.dispose();browser.restore();}
});


test('armored palms fill the cuffs without moving the wrist or compounding across poses',()=>{
 const browser=browserFixture(),hero=actor(current);
 const at=bone=>bone.getWorldPosition(new T.Vector3());
 try{
  const palms=hero.arms.map(arm=>arm.foot.getObjectByName(arm.foot.name+'Middle1'));
  for(const t of [0,.25,.5,.75,1]){
   hero.apply(pose({footMode:2,footBlend:1,footCycle:t*.88,footPhase:t*.88,footTime:t*.61,speed:5.4,velocityZ:5.4,headingY:0}));
   hero.arms.forEach(({knee,foot},i)=>{
    const length=at(foot).distanceTo(at(palms[i])),forearm=at(foot).distanceTo(at(knee));
    assert(length>.094&&length<.108,'wrist to middle knuckle');
    assert(length/forearm>.35&&length/forearm<.42);
    assert(at(foot).sub(at(knee)).angleTo(at(palms[i]).sub(at(foot)))<.12);
   });
  }
 }finally{hero.dispose();browser.restore();}
});

test('a rider returning from ahead of the wheel turns the boots with the hips throughout remount',()=>{
 const browser=browserFixture(),hero=actor(current);
 const bind=hero.legs.map(l=>l.foot.quaternion.clone().normalize());
 try{
  current.prepareOnFootRider(hero);
  for(const side of [-1,1]){
   const core=new current.RideCore(terrain,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
   core.controller.knockOff('collision',{speed:5,vx:side*.22,vz:5});
   let last,steps=0;
   for(let frame=0;frame<820;frame++){
    core.advance(1/120,{reset:frame===225});
    const p=core.current;
    if(p.footMode!==3||p.footMountTime<1.23)continue;
    browser.step();hero.apply({...p});hero.root.updateMatrixWorld(true);
    const boots=hero.legs.map(l=>l.foot.getWorldPosition(new T.Vector3()));
    const local=hero.legs.map(l=>l.foot.quaternion.clone().normalize());
    assert(boots[0].distanceTo(boots[1])<.85,'feet split across the entire wheel');
    assert(hero.hips.getWorldPosition(new T.Vector3()).y-p.y>.74,'pelvis collapses during the turn');
    for(const i of [0,1]){
     assert(T.MathUtils.radToDeg(local[i].angleTo(bind[i]))<41);
     if(last)assert(T.MathUtils.radToDeg(local[i].angleTo(last[i]))<18,'ankle snaps at the start of the turn');
    }
    last=local;steps++;
   }
   assert(steps>70&&!core.controller.crashed);
  }
 }finally{hero.dispose();browser.restore();}
});

test('armored EUC rider keeps a soft cruise, hips behind the hub under braking and loaded knees on impact',()=>{
 const browser=browserFixture(),hero=actor(current);
 const restore=current.installRiderPresentation((m,p)=>current.articulateEuc(m,p,0,false));
 try{
  const xyz=o=>hero.root.worldToLocal(o.getWorldPosition(new T.Vector3()));
  const flex=l=>T.MathUtils.radToDeg(xyz(l.knee).sub(xyz(l.upper)).angleTo(xyz(l.foot).sub(xyz(l.knee))));
  const fit=overrides=>{
   const p=Object.freeze(pose({speed:7,...overrides}));hero.apply(p);
   for(const l of hero.legs){
    const ankle=l.foot.getWorldPosition(new T.Vector3());
    assert(ankle.distanceTo(hero.pedalTarget(l,p.suspensionOffset))<.0001,'boot detached from pedal');
   }
   return {knee:flex(hero.legs[0]),elbow:flex(hero.arms[0]),hips:xyz(hero.hips),head:xyz(hero.head),
    hands:hero.arms.map(l=>xyz(l.foot).sub(xyz(l.upper)))};
  };
  const cruise=fit({});
  assert(cruise.knee>18&&cruise.knee<38);
  assert(cruise.elbow>15&&cruise.elbow<40&&cruise.hands[0].y<-.46);
  const drive=fit({riderPitch:.35,attack:.9}),brake=fit({riderPitch:-.45,brakeAmount:1});
  assert(drive.head.z>cruise.head.z+.15);
  assert(brake.hips.z<cruise.hips.z-.10&&brake.knee>cruise.knee+15);
  assert(brake.hands.every(h=>h.z>.12),'the arms trail in front during braking');
  const down=fit({landingCompression:1,suspensionOffset:-.06});
  assert(down.knee>cruise.knee+35&&down.hips.y<cruise.hips.y-.16&&down.head.z>down.hips.z);
  for(const sign of [-1,1]){
   const p={speed:13,rollAngle:sign*.57,riderRoll:sign*.41,turnIntent:-sign*.7,
    suspensionOffset:-.045,wheelPitch:.038,groundRoll:-sign*.06,bodyBob:.006,wobbleRoll:.013};
   const bank=fit(p);
   assert(Math.abs(bank.head.x-bank.hips.x)<.33,'head follows the road through the bank');
   hero.apply(pose({speed:4,trickFoot:1}));
   assert.deepEqual(fit(p),bank,'seeking must not accumulate shoulder, wrist or boot rotation');
  }
 }finally{restore();hero.dispose();browser.restore();}
});

test('real EUC launch, carve, stop, one-foot glide and hop keep the supporting boots anchored',()=>{
 const browser=browserFixture(),hero=actor(current);
 let clock=0;
 const restore=current.installRiderPresentation((m,p)=>current.articulateEuc(m,p,clock,false));
 try{
  const pos=o=>o.getWorldPosition(new T.Vector3()),local=o=>hero.root.worldToLocal(pos(o));
  const neutral=hero.legs.map(l=>l.foot.quaternion.clone().normalize());
  let glide=0,plant=0,air=0,landing=0,bankL=0,bankR=0,frames=0;
  for(const [seconds,input] of [
   [8.7,t=>({throttle:t<2.3?.88:t<5.25?.15:t>7.75?.7:-.99,steer:t>2.05&&t<5.05?.61*Math.sin((t-2.05)*2*Math.PI/3):0})],
   [3.5,(t,n)=>({throttle:t<.62?.81:.09,trick:n===102?4:0})],
   [3.5,(t,n)=>({throttle:t<.89?.74:.08,trick:n===128?1:0})]
  ]){
   const core=new current.RideCore(terrain,{spawn:{position:{x:0,y:2,z:0},headingY:0}});
   const joints=[...hero.legs,...hero.arms].flatMap(l=>[l.upper,l.knee,l.foot]);
   let last;
   for(let n=0;n<seconds*120;n++){
    clock=n/120;core.advance(1/120,input(clock,n));if(n%2)continue;
    const p=core.current;
    browser.step();hero.apply(p);frames++;
    assert(!p.crashBlend);
    for(let i=0;i<2;i++){
     const l=hero.legs[i];
     if(i===1||(!p.trickFoot&&!p.stopFoot))
      assert(pos(l.foot).distanceTo(hero.pedalTarget(l,p.suspensionOffset))<.0001,'supporting boot moved at '+clock);
     assert(l.foot.quaternion.clone().normalize().angleTo(neutral[i])<Math.PI/4,'ankle folded at '+clock);
    }
    const next=joints.map(j=>j.quaternion.clone().normalize());
    if(last)next.forEach((q,j)=>assert(q.angleTo(last[j])<.32,joints[j].name+' snapped at '+clock));
    last=next;
    if(p.trickFoot>.98){
     const boot=local(hero.legs[0].foot);
     assert(boot.z>.35&&boot.y>.57&&local(hero.hips).x<-.05);
     assert(local(hero.arms[0].foot).x-local(hero.arms[1].foot).x>.93);
     glide++;
    }
    if(p.stopFoot>.99){assert(local(hero.legs[0].foot).y<.16);plant++;}
    if(p.airHeight>.25)air++;
    if(p.landingCompression>.25)landing++;
    if(p.rollAngle>.22)bankL++;
    if(p.rollAngle<-.22)bankR++;
   }
  }
  assert(frames>=940&&glide>40&&plant>12&&air>10&&landing>2&&bankL>5&&bankR>5);
 }finally{restore();hero.dispose();browser.restore();}
});
