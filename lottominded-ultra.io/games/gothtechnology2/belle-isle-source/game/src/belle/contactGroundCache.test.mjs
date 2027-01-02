import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const game=fileURLToPath(new URL('../../',import.meta.url));
const work=path.join(game,'.test');
// Keep the previous string-key cache as an independent oracle. The actual
// probe selection, native skinning, ground sampler and contact arithmetic stay
// unchanged in both bundles. Trace only records the completed vertex reads.
async function implementation(stringKeys,trace=false,eagerSupport=false){
 const outfile=path.join(work,`contact-ground-${stringKeys?'strings':'numbers'}${trace?'-trace':''}${eagerSupport?'-eager':''}.mjs`);
 await build({absWorkingDir:game,stdin:{contents:`export {ThreeRiderView} from './runtime/elmwood-source/src/detroit/riding/threeRiderView.ts';export {createPose} from './runtime/ride-core/src/controller.ts';export {HUMAN_PROFILE,MASCOT_PROFILE} from './runtime/ride-core/src/profiles.ts';export {FallMotion,getUpPose} from './runtime/ride-core/src/fallMotion.ts';export {FallenSupport} from './runtime/ride-core/src/fallenSupport.ts';export {ContactVertices} from './runtime/ride-core/src/contactVertices.ts';export {CrashContact} from './runtime/elmwood-source/src/detroit/riding/crashContact.ts';`,resolveDir:game,loader:'ts'},outfile,bundle:true,platform:'node',format:'esm',external:['three'],alias:{'@digital-static/ridecore':path.join(game,'runtime/ride-core/src/index.ts')},logLevel:'error',plugins:[{name:'contact-parity',setup(b){
  b.onResolve({filter:/\.(?:css|webp)(?:\?.*)?$/},args=>({path:args.path,namespace:'test-browser-assets'}));
  b.onLoad({filter:/.*/,namespace:'test-browser-assets'},()=>({contents:'export default "";',loader:'js'}));
  b.onLoad({filter:/(?:fallenSupport|crashContact)\.ts$/},async args=>{
   let source=await fs.readFile(args.path,'utf8');
   const fallen=args.path.endsWith('fallenSupport.ts');
   if(fallen&&eagerSupport){
    // Preserve the pre-optimization loop, including the unconditional second
    // full-rider pass. Both sides use the same numeric terrain cache.
    const start=source.indexOf('  for(const [isLeg,limbs]'),end=source.indexOf('\n }',start);
    assert(start>=0&&end>start);
    source=source.slice(0,start)+`  for(const [isLeg,limbs] of [[true,rig.legs],[false,rig.arms]] as const)for(const limb of limbs){
   const current=limb.foot.getWorldPosition(new Vector3()),target=current.clone();
   target.y=terrain?terrain.sampleGround(target.x,target.z,createGroundSample(),floor).height:floor;
   target.y+=(isLeg?.085:.075)*scale+.025;
   target.lerpVectors(current,target,weight);
   if(isLeg)this.solveLeg(rig,limb,target);else this.fitArm(rig,limb,target);
   rig.rider.updateMatrixWorld(true);
   // Fit the actual boot/glove thickness, not just its ankle/wrist joint.
   const correction=this.lift((isLeg?this.shins:this.limbs).get(limb.foot)??[],floor,terrain,.03);
   if(correction>0){target.copy(limb.foot.getWorldPosition(new Vector3()));target.y+=correction*weight;if(isLeg)this.solveLeg(rig,limb,target);else this.fitArm(rig,limb,target);}
   rig.rider.updateMatrixWorld(true);
  }`+source.slice(end);
   }
   if(stringKeys){
    // Reconstruct the original world-coordinate key independently of the
    // packing bounds and cell-index arithmetic used by the production code.
    const start=source.indexOf('const iCell=Math.round(');
    const end=source.indexOf(fallen?'let ground=this.groundCache.get(key);':'let sample=groundCache.get(key);',start);
    assert(start>=0&&end>start);
    const point=fallen?'p':'this.point';
    source=source.slice(0,start)+`const x=Math.round(${point}.x/.35)*.35,z=Math.round(${point}.z/.35)*.35,key=x+','+z;
`+source.slice(end);
   }
   if(trace){
    const needle=fallen?'this.contactVertices.point(i,p);':'this.contactVertices.point(index,this.point);';
    const record=fallen?'globalThis.__contactGroundTrace?.(mesh,i,p);':'globalThis.__contactGroundTrace?.(mesh,index,this.point);';
    assert(source.includes(needle));source=source.replace(needle,needle+record);
   }
   return{contents:source,loader:'ts'};
  });
 }}]});
 return import(pathToFileURL(outfile).href);
}
async function asset(relative,root=path.join(game,'public')){
 const bytes=await fs.readFile(path.join(root,relative)),length=bytes.readUInt32LE(12),data=JSON.parse(bytes.subarray(20,20+length).toString());
 data.materials=(data.materials??[]).map(m=>({name:m.name}));
 const json=Buffer.from(JSON.stringify(data)),padded=Buffer.alloc(Math.ceil(json.length/4)*4,32);json.copy(padded);
 const binary=bytes.subarray(20+length),output=Buffer.alloc(20+padded.length+binary.length);
 output.write('glTF');output.writeUInt32LE(2,4);output.writeUInt32LE(output.length,8);output.writeUInt32LE(padded.length,12);output.writeUInt32LE(0x4e4f534a,16);padded.copy(output,20);binary.copy(output,20+padded.length);
 return new GLTFLoader().parseAsync(output.buffer.slice(output.byteOffset,output.byteOffset+output.byteLength),'');
}
const ids=['DS_Armored_Rider_01','DS_Man_01','DS_Hoodie_Woman_01','DS_Mascot_Hoodie_01','DS_Mascot_Suit_01'];
const [current,previous,wheel,...riders]=await Promise.all([implementation(false,true),implementation(true,true),asset('exports/glb/DS_EUC_01/DS_EUC_01_LOD1.glb'),...ids.map((id,i)=>asset('exports/rigged-heroes/'+id+'.glb',i?path.resolve(game,'../../elmwood-source/public'):undefined))]);
const terrain={sampleGround(x,z,out){out.height=2+x*.001+z*.002;out.normal={x:-.001,y:1,z:-.002};out.surface='pavement';out.offCourse=false;return out;},raycastObstacle(){return null;}};
function browserFixture(){
 let now=2000,reduced=false;
 const globals=new Map(['window','document','matchMedia'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),clock=Object.getOwnPropertyDescriptor(performance,'now'),load=T.TextureLoader.prototype.loadAsync;
 Object.assign(globalThis,{window:new EventTarget(),document:{documentElement:{dataset:{}}},matchMedia:()=>Object.assign(new EventTarget(),{matches:reduced})});
 Object.defineProperty(performance,'now',{configurable:true,value:()=>now});T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
 return{step(){now+=1000/60;},reduced(value){reduced=value;},restore(){for(const[k,d]of globals)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;T.TextureLoader.prototype.loadAsync=load;}};
}
function actor(api,ground=terrain,index=0){const id=ids[index],profile=id.includes('Mascot')?api.MASCOT_PROFILE:api.HUMAN_PROFILE;const view=new api.ThreeRiderView(riders[index],wheel,ground,{...profile,id});const scene=new T.Scene();scene.add(view.root);return view;}
function cases(api){
 const pose=(overrides={})=>({...api.createPose(),x:464.05,y:4.225,z:880.67,headingY:.6,...overrides});
 const rows=[['idle',pose()]];
 for(let i=0;i<16;i++){const f=i/15,s=Math.sin(f*Math.PI*2);rows.push(['ride '+i,pose({x:464+i*.13,z:880+i*.2,headingY:.6+f,speed:3+f*14,rollAngle:s*.42,riderRoll:s*.27,riderPitch:s*.3,brakeAmount:f>.7?.75:0,groundRoll:s*.06,wheelPitch:s*.02,wheelSpin:i*.7,bodyBob:s*.006,crouch:f>.4&&f<.6?.8:0,turnIntent:s,riderTurnTwist:s*.2,riderLookYaw:s*.3,stopFoot:i===0?.7:0})]);}
 rows.push(['natural motion',pose({speed:12,naturalMotion:1,bodyDrop:.14,bodyPitch:.31,bodyLateral:.03,bodyHipTilt:.04,bodyHipYaw:.07,bodyChestRoll:.04,bodyHeadRoll:.12,bodyTwist:.15,bodyLook:.2,shoulderL:.07,shoulderR:-.1,handLX:.09,handRX:-.07,handLY:.15,handRY:.2,handLZ:.1,handRZ:.12,armBank:.05,armSwing:.08})]);
 rows.push(['reverse',pose({speed:-3,reverseBlend:1,riderLookYaw:.7})],['takeoff',pose({speed:8,takeoffExtension:.8})],['airborne',pose({speed:8,airBlend:1,airHeight:1.1,crouch:.35})],['landing',pose({speed:7,landingCompression:.9,landingAnticipation:.7})]);
 for(let i=0;i<5;i++)rows.push(['dismount '+i,pose({footMode:1,footBlend:i/4,footTime:i/10,parkX:464,parkY:4.2,parkZ:880,parkHeading:.6})]);
 for(const[name,extra]of [['walk',{speed:2}],['run',{speed:5.4}],['crouch',{speed:1.1,footCrouch:1}],['prone',{speed:.7,footProne:1}],['evade',{speed:2,footEvade:.4,footEvadeDir:-1}],['vault',{speed:1.8,footVault:.4}],['jump',{speed:2,footJump:1,airHeight:.5,airBlend:1}]])for(let i=0;i<4;i++)rows.push([name+' '+i,pose({footMode:2,footBlend:1,footPhase:(i+.25)/4,footCycle:2+i/4,footTime:2+i/4,velocityX:.7,velocityZ:1.4,parkX:463,parkY:4.2,parkZ:879,parkHeading:.6,...extra})]);
 for(let i=0;i<7;i++)rows.push(['mount '+i,pose({footMode:3,footBlend:1-i/6,footMountTime:i*.4,footTime:5+i*.4,parkX:464,parkY:4.2,parkZ:880,parkHeading:.6})]);
 for(const side of [-1,1])for(const reason of ['obstacle','wobble']){
  const initial=pose({speed:12,rollAngle:side*.38,naturalMotion:1}),fall=new api.FallMotion(initial,reason),rest={...initial};
  for(let i=0;i<=8;i++){const p={...initial};fall.sample(fall.settleTime*i/8,p);rows.push([`fall ${reason} ${side} ${i}`,p]);Object.assign(rest,p);}
  for(let i=1;i<=6;i++){const p={...rest};api.getUpPose(rest,i/6,p,i%2===0);rows.push([`recover ${reason} ${side} ${i}`,p]);}
 }
 rows.push(['recovered reset',pose({crashForward:1,wheelCrashLateral:.5})],['repeated reset',pose()]);
 return rows;
}
function nodes(root){const result=[];root.traverse(o=>result.push(o));return result;}
function compareActors(a,b,label){
 const left=nodes(a.root),right=nodes(b.root);assert.equal(left.length,right.length);
 for(let i=0;i<left.length;i++){const x=left[i],y=right[i],name=label+' '+x.name;assert.equal(x.name,y.name);assert.equal(x.visible,y.visible,name);assert.deepEqual([...x.position,...x.quaternion,...x.scale],[...y.position,...y.quaternion,...y.scale],name+' local');assert.deepEqual(x.matrix.elements,y.matrix.elements,name+' local matrix');assert.deepEqual(x.matrixWorld.elements,y.matrixWorld.elements,name+' published world');}
 a.root.updateMatrixWorld(true);b.root.updateMatrixWorld(true);
 for(let i=0;i<left.length;i++){const x=left[i],y=right[i];if(!x.isSkinnedMesh)continue;x.skeleton.update();y.skeleton.update();assert.deepEqual(x.skeleton.boneMatrices,y.skeleton.boneMatrices,label+' skin '+x.name);}
}
function measure(action,iterations){const start=process.hrtime.bigint();for(let i=0;i<iterations;i++)action(i);return Number(process.hrtime.bigint()-start)/1e6/iterations;}
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
function record(action){const vertices=[];globalThis.__contactGroundTrace=(mesh,index,p)=>vertices.push([mesh.name,index,...p]);try{return{value:action(),vertices};}finally{delete globalThis.__contactGroundTrace;}}
function loggedTerrain(queries,mutate=()=>{}){return{...terrain,sampleGround(x,z,out,floor){queries.push([x,z,floor]);mutate(queries.length);return terrain.sampleGround(x,z,out,floor);}};}
test('settled limb updates match eager full-rider propagation at every contact',async()=>{
 const eager=await implementation(false,true,true),browser=browserFixture();
 const rows=cases(current).filter(([,p])=>p.crashKind&&p.crashSettle>0&&p.crashRecovery<.2);
 let a,b,poses=0,vertices=0,samples=0,saved=0;
 const capture=(actor,p)=>{
  let walks=0;
  const update=actor.rider.updateMatrixWorld;
  actor.rider.updateMatrixWorld=function(force){walks++;return update.call(this,force);};
  try{return{...record(()=>actor.apply({...p})),walks};}
  finally{actor.rider.updateMatrixWorld=update;}
 };
 try{
  for(let rig=0;rig<riders.length;rig++){
   const left=[],right=[];
   a=actor(eager,loggedTerrain(left),rig);b=actor(current,loggedTerrain(right),rig);
   for(const [label,p]of rows){
    browser.step();left.length=right.length=0;
    const x=capture(a,p),y=capture(b,p),name=ids[rig]+' '+label;
    assert.deepEqual(y.vertices,x.vertices,name+' contact vertices');
    assert.deepEqual(right,left,name+' terrain order');compareActors(a,b,name);
    assert.equal(x.walks-y.walks,2*(b.legs.length+b.arms.length),name+' full-rider walks saved');
    poses++;vertices+=x.vertices.length;samples+=left.length;saved+=x.walks-y.walks;
   }
   a.dispose();b.dispose();a=b=undefined;
  }
  assert(poses>0&&vertices>0&&samples>0&&saved>0);
  console.log(JSON.stringify({measurement:'settled limb parity',rigs:riders.length,poses,vertices,terrainSamples:samples,fullRiderWalksSaved:saved}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
test('numeric ground cache preserves every contact vertex, sample and pose on all five authored rigs',()=>{
 const browser=browserFixture();let a,b,vertices=0,samples=0,poses=0;
 try{
  for(let rig=0;rig<riders.length;rig++)for(const reduced of [false,true]){
   browser.reduced(reduced);const left=[],right=[];a=actor(previous,loggedTerrain(left),rig);b=actor(current,loggedTerrain(right),rig);
   for(const[label,p]of cases(current)){
    browser.step();left.length=right.length=0;const x=record(()=>a.apply({...p})),y=record(()=>b.apply({...p}));
    assert.deepEqual(y.vertices,x.vertices,ids[rig]+' '+label+' every vertex');assert.deepEqual(right,left,label+' every terrain sample');compareActors(a,b,ids[rig]+' '+label);vertices+=x.vertices.length;samples+=left.length;poses++;
   }
   a.dispose();b.dispose();a=b=undefined;
  }
  console.log(JSON.stringify({measurement:'exact contact parity',rigs:riders.length,poses,vertices,terrainSamples:samples,reducedMotion:[false,true]}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
function firstSkin(view){return nodes(view.rider).find(mesh=>mesh.isSkinnedMesh&&mesh.geometry.attributes.position.count>8);}
function changingTerrain(state,queries){
 return{...terrain,sampleGround(x,z,out,floor){
  out.height=floor+state.instance*.03125+state.step*.0625+x*.0001+z*.0002;
  out.normal={x:state.step%2?-.0375:.025,y:1,z:state.instance?.0125:-.01875};
  out.surface=state.step%2?'grass':'pavement';out.offCourse=state.instance===1;
  queries.push([x,z,floor,out.height,out.normal.x,out.normal.y,out.normal.z,out.surface,out.offCourse]);return out;
 }};
}
function activePose(mode){
 const rows=cases(current);
 const p=mode==='settle'?rows[0][1]:rows.find(([,p])=>p.crashMotion&&p.crashBlend>0&&(mode==='apply'?p.crashKind&&p.crashSettle>=.99&&p.crashRecovery===0:p.crashRecovery>.25&&p.crashRecovery<.8))?.[1];
 assert(p,mode+' must exercise a genuine active contact pose');return p;
}
test('same-cell contact caches refresh changing terrain and floor and remain owned by each rider',()=>{
 const browser=browserFixture(),live=[];let checks=0,overlappingCells=0;
 try{
  for(const mode of ['settle','apply','recover']){
   const pose=activePose(mode),pairs=[0,1].map(instance=>{
    const state={instance,step:0},left=[],right=[],a=actor(previous,changingTerrain(state,left)),b=actor(current,changingTerrain(state,right));live.push(a,b);
    if(mode==='settle'){a.apply({...pose});b.apply({...pose});}
    return{state,left,right,a,b,prior:new Map()};
   });
   assert.notEqual(pairs[0].a.fallenSupport.groundCache,pairs[1].a.fallenSupport.groundCache,'old oracle owns one cache per rider');
   assert.notEqual(pairs[0].b.fallenSupport.groundCache,pairs[1].b.fallenSupport.groundCache,'numeric implementation owns one cache per rider');
   for(let step=0;step<4;step++)for(const pair of step%2?[...pairs].reverse():pairs){
    const{state,left,right,a,b}=pair;state.step=step;left.length=right.length=0;browser.step();
    const p={...pose,y:pose.y+step*.125},floor=mode==='settle'?p.y:p.y-p.airHeight;
    const invoke=view=>mode==='settle'?view.riderContact.settle(view.rider,floor,view.terrain,.025,.7):view.apply({...p});
    const old=record(()=>invoke(a)),numeric=record(()=>invoke(b));
    assert.deepEqual(numeric,old,mode+' every vertex and return value');assert.deepEqual(right,left,mode+' ordered ground inputs and outputs');compareActors(a,b,mode+' dynamic ground');
    assert(left.length>0,mode+' must sample terrain');assert(left.every(row=>Object.is(row[2],floor)),mode+' current floor reaches every sampler');
    const cells=new Map(left.map(row=>[row[0]+','+row[1],row]));
    if(step){let reused=0;for(const[key,row]of cells){const prior=pair.prior.get(key);if(!prior)continue;reused++;assert.notEqual(row[2],prior[2],'floor changed at the same cell');assert.notEqual(row[3],prior[3],'height changed at the same cell');assert.notEqual(row[4],prior[4],'normal changed at the same cell');}assert(reused>0,mode+' consecutive calls must revisit real cells');overlappingCells+=reused;}
    pair.prior=cells;checks++;
   }
   for(const{a,b}of pairs){a.dispose();b.dispose();live.splice(live.indexOf(a),1);live.splice(live.indexOf(b),1);}
  }
  console.log(JSON.stringify({measurement:'changing terrain and cache ownership parity',modes:['settle','apply','recover'],instances:2,consecutiveCalls:4,checks,overlappingCells}));
 }finally{for(const view of live)view.dispose();browser.restore();}
});
test('changing-terrain regression detects a missing apply or recover cache clear',()=>{
 const browser=browserFixture();let a,b;
 try{
  for(const mode of ['apply','recover']){
   const state={instance:0,step:0},left=[],right=[],pose=activePose(mode);a=actor(previous,changingTerrain(state,left));b=actor(current,changingTerrain(state,right));
   browser.step();a.apply({...pose});b.apply({...pose});assert.deepEqual(right,left);compareActors(a,b,mode+' negative-control starting pose');
   assert(b.fallenSupport.groundCache.size>0,mode+' negative control must start with a populated cache');
   // This deliberately broken observer fixture removes only the next clear.
   // It must be distinguishable from the unchanged string-key implementation.
   b.fallenSupport.groundCache.clear=()=>{};state.step=1;left.length=right.length=0;browser.step();
   const next={...pose,y:pose.y+.125};a.apply({...next});b.apply({...next});
   assert.notDeepEqual(right,left,mode+' stale-cache mutation must fail ordered terrain parity');
   assert.throws(()=>compareActors(a,b,mode+' stale cache'),assert.AssertionError,mode+' stale-cache mutation must fail complete pose parity');
   a.dispose();b.dispose();a=b=undefined;
  }
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
function editSkin(view,kind){
 // SkeletonUtils keeps authored inverse arrays shared. Isolate the two oracle
 // actors while preserving that sharing among meshes within each actor.
 const inverses=new Map();view.rider.traverse(object=>{if(!object.isSkinnedMesh)return;const old=object.skeleton.boneInverses;if(!inverses.has(old))inverses.set(old,old.map(matrix=>matrix.clone()));object.skeleton.boneInverses=inverses.get(old);});
 const mesh=firstSkin(view);mesh.geometry=mesh.geometry.clone();const geometry=mesh.geometry,position=geometry.attributes.position;
 if(kind.startsWith('morph')){
  geometry.morphTargetsRelative=kind==='morph-relative';
  geometry.morphAttributes.position=[.01,-.013].map(offset=>{const values=new Float32Array(position.count*3);for(let i=0;i<position.count;i++)for(let c=0;c<3;c++)values[i*3+c]=(geometry.morphTargetsRelative?0:position.getComponent(i,c))+offset*(c+1)*(1+i%3);return new T.Float32BufferAttribute(values,3);});
  mesh.updateMorphTargets();mesh.morphTargetInfluences=[.25,.6];
 }
 if(kind==='zero-invalid-index'||kind==='nonzero-invalid-index'||kind==='nan-weights'){
  const index=view.riderContact.probes.find(probe=>probe.mesh===mesh).indices[0],weights=geometry.attributes.skinWeight,joints=geometry.attributes.skinIndex;
  for(let i=0;i<4;i++){weights.setComponent(index,i,0);joints.setComponent(index,i,mesh.skeleton.bones.length+10);}
  if(kind==='nonzero-invalid-index')weights.setX(index,1);
  if(kind==='nan-weights'){weights.setX(index,NaN);joints.setX(index,0);}
 }
 return mesh;
}
test('native skinning and custom methods stay live across contact vertex reads',()=>{
 const browser=browserFixture();let a,b,vertices=0;
 try{
  for(const kind of ['morph-relative','morph-absolute','zero-invalid-index','nan-weights','bone-inverse-bind-mutation','custom-method-change']){
   a=actor(previous);b=actor(current);const am=editSkin(a,kind),bm=editSkin(b,kind),left=[],right=[];
   const mutate=mesh=>step=>{
    if(step!==1)return;
    if(kind.startsWith('morph'))mesh.morphTargetInfluences[0]=.875;
    if(kind==='bone-inverse-bind-mutation'){
     mesh.skeleton.bones[0].matrixWorld.elements[12]+=.125;
     mesh.skeleton.boneInverses[0]=mesh.skeleton.boneInverses[0].clone();mesh.skeleton.boneInverses[0].elements[5]*=1.00013;
     mesh.bindMatrix.elements[14]-=.03125;mesh.bindMatrixInverse=mesh.bindMatrixInverse.clone();mesh.bindMatrixInverse.elements[13]+=.0625;
    }
    if(kind==='custom-method-change'){
     const original=mesh.getVertexPosition;
     mesh.getVertexPosition=function(index,target){const value=original.call(this,index,target);value.x+=.035*(index%3);return value;};
    }
   };
   const x=record(()=>a.riderContact.settle(a.rider,2,loggedTerrain(left,mutate(am)),.025,.7));
   const y=record(()=>b.riderContact.settle(b.rider,2,loggedTerrain(right,mutate(bm)),.025,.7));
   assert.deepEqual(y,x,kind+' vertices and returned lift');assert.deepEqual(right,left,kind+' terrain order');compareActors(a,b,kind);vertices+=x.vertices.length;
   a.dispose();b.dispose();a=b=undefined;
  }
  a=actor(previous);b=actor(current);editSkin(a,'nonzero-invalid-index');editSkin(b,'nonzero-invalid-index');
  const error=view=>{let thrown;try{view.riderContact.settle(view.rider,2,terrain);}catch(e){thrown=e;}assert(thrown instanceof TypeError,'nonzero invalid bone must throw the native TypeError');return[thrown.name,thrown.message];};
  assert.deepEqual(error(b),error(a),'nonzero invalid bone keeps the native error');
  console.log(JSON.stringify({measurement:'live native skinning parity',cases:7,vertices}));
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
function pointProbe(points){const mesh=new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points.flat(),3)));mesh.name='numeric-grid';mesh.getVertexPosition=function(index,target){return target.set(...points[index]);};return{mesh,indices:points.map((_,i)=>i)};}
function bareSupport(api){const value=Object.create(api.FallenSupport.prototype);value.groundCache=new Map();value.contactVertices=new api.ContactVertices();value.point=new T.Vector3();return value;}
test('park cell keys distinguish both signed axes and never wrap outside the packed range',()=>{
 const points=[];
 for(const i of [-98304,-32769,-32768,-1,0,1,32767,32768,65535,65536,98303]){
  for(const j of [-65537,-32769,-32768,-1,0,1,32767,32768,65535,65536,98304]){
   for(const jitter of [0,.03])points.push([i*.35+jitter,1+jitter,j*.35-jitter]);
  }
 }
 const pairs=[bareSupport(previous),bareSupport(current)],rows=[[],[]];
 const run=(support,n)=>record(()=>support.lift([pointProbe(points)],2,loggedTerrain(rows[n]),.025));
 assert.deepEqual(run(pairs[0],0),run(pairs[1],1));
 assert.deepEqual(rows[0],rows[1]);
 assert.equal(rows[1].length,points.length/2);
});
test('numeric cell keys preserve signed zero, nonfinite coordinates, repeated cells and reentrant clearing',()=>{
 const points=[[0,0,0],[-0,.1,-0],[.12,.2,.11],[-.12,.3,-.11],[.35,.4,-.35],[.35,.5,-.35],[1e25,.6,1e-25],[1e25,.7,1e-25],[NaN,.8,NaN],[NaN,.9,NaN],[Infinity,1,-Infinity],[Infinity,1.1,-Infinity]],a=bareSupport(previous),b=bareSupport(current),left=[],right=[];
 const run=(support,queries)=>record(()=>support.lift([pointProbe(points)],2,loggedTerrain(queries),.025));
 assert.deepEqual(run(b,right),run(a,left));assert.deepEqual(right,left,'numeric key equivalence');
 assert.equal(left.length,4,'same numeric cells are sampled once, including nonfinite world points');
 // Reentrant clearing must retain the sample returned by the callback.
 const repeated=[[0,0,0],[0,.1,1],[0,.2,1],[0,.3,2],[0,.4,1]];
 for(const support of [a,b])support.groundCache.clear();left.length=right.length=0;
 const reentrant=(support,queries)=>record(()=>support.lift([pointProbe(repeated)],2,loggedTerrain(queries,step=>{if(step===2)support.groundCache.clear();}),.025));
 assert.deepEqual(reentrant(b,right),reentrant(a,left));assert.deepEqual(right,left,'reentrant clear preserves samples');assert.equal(left.length,3);
});
test('optional CPU benchmark of actual contact methods and full fallen pose updates',{skip:process.env.BELLE_CONTACT_BENCHMARK!=='1'},async()=>{
 const [numeric,strings]=await Promise.all([implementation(false),implementation(true)]),browser=browserFixture();let a,b;
 try{
  a=actor(strings);b=actor(numeric);const rows=cases(numeric).filter(([name])=>name.startsWith('fall')||name.startsWith('recover')).map(([,p])=>p),settled=rows.find(p=>p.crashSettle>=.99&&p.crashKind);
  a.apply({...settled});b.apply({...settled});compareActors(a,b,'benchmark starting pose');
  const benchmark=(label,before,after,iterations)=>{const left=[],right=[];measure(before,iterations);measure(after,iterations);for(let i=0;i<9;i++){if(i%2){left.push(measure(before,iterations));right.push(measure(after,iterations));}else{right.push(measure(after,iterations));left.push(measure(before,iterations));}}console.log(JSON.stringify({measurement:label,scope:'Linux Node CPU; not native browser acceptance or historical stall attribution',iterations,rounds:9,stringMs:median(left),numericMs:median(right),ratio:median(right)/median(left),stringRounds:left,numericRounds:right}));};
  benchmark('actual CrashContact.settle on shipped armored rider',()=>a.riderContact.settle(a.rider,2,terrain,.025,0),()=>b.riderContact.settle(b.rider,2,terrain,.025,0),192);
  benchmark('actual FallenSupport.lift over all shipped armored rider probes',()=>{a.fallenSupport.groundCache.clear();a.fallenSupport.lift(a.riderContact.probes,2,terrain,.025);},()=>{b.fallenSupport.groundCache.clear();b.fallenSupport.lift(b.riderContact.probes,2,terrain,.025);},192);
  benchmark('actual ThreeRiderView.apply across fall/recovery poses',i=>{browser.step();a.apply({...rows[i%rows.length]});},i=>{browser.step();b.apply({...rows[i%rows.length]});},128);
 }finally{a?.dispose();b?.dispose();browser.restore();}
});
