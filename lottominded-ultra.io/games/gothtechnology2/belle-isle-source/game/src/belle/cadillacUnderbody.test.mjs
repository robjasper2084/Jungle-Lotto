import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {fitSilverCadillacWheels,fitCadillacWireWheels} from './cadillacWireWheels.ts';

// Load the same TypeScript graph as the ride in memory, keeping one Three
// instance so the raycaster sees the real chassis, body and wheel materials.
const entry=new URL('./cadillacRide.ts',import.meta.url);
const source=buildSync({entryPoints:[fileURLToPath(entry)],bundle:true,write:false,platform:'node',
 format:'esm',packages:'external',loader:{'.css':'empty'}}).outputFiles[0].text;
const hooks=registerHooks({load(url,ctx,next){
 return url===entry.href?{format:'module',shortCircuit:true,source}:next(url,ctx);
}});
const {CadillacRide,cloneCadillacModel,fitCadillacPreview}=await import(entry.href);
hooks.deregister();

async function model(red){
 const file=red?'hydraulics-cadillac':'silver-cadillac';
 const buffer=readFileSync(new URL('../../public/belle/vehicles/'+file+'.glb',import.meta.url));
 const end=20+buffer.readUInt32LE(12),json=JSON.parse(buffer.subarray(20,end));
 // Node cannot decode textures. Leave the original binary mesh data intact.
 json.materials=json.materials.map(({name})=>({name}));
 const glb=Buffer.from(buffer);
 glb.fill(32,20,end);glb.write(JSON.stringify(json),20);
 const scene=(await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'')).scene;
 (red?fitCadillacWireWheels:fitSilverCadillacWheels)(scene);
 return scene;
}
const road={map:{spawn:{x:0,z:0,heading:0},roads:[{points:[[0,-20],[0,20]]}]},height:()=>0,
 land:()=>true,obstructed:()=>false,bridge:()=>({active:false,t:0,side:0}),raycastObstacle:()=>null};
const vector=()=>new T.Vector3();
// Use Three's actual allocation, version and subrange handling. Only the GL
// storage is simulated, including the byte destination and element offsets.
function suspensionBuffers(){
 let bound;
 const writes=[];
 const bytes=array=>new Uint8Array(array.buffer,array.byteOffset,array.byteLength);
 const gl={FLOAT:0x1406,ARRAY_BUFFER:0x8892,
  createBuffer:()=>({}),bindBuffer:(_,buffer)=>{bound=buffer;},
  bufferData:(_,array)=>{bound.data=bytes(array).slice();writes.push(['full',0,array.byteLength]);},
  bufferSubData:(_,offset,array,start=0,count=array.length-start)=>{
   const source=bytes(array.subarray(start,start+count));
   bound.data.set(source,offset);writes.push(['partial',offset,source.length]);
  }
 };
 const gpu=WebGLAttributes(gl);
 return (attribute,expected)=>{
  writes.length=0;
  gpu.update(attribute,gl.ARRAY_BUFFER);
  assert.deepEqual(writes,expected?[expected]:[]);
  assert.deepEqual(gpu.get(attribute).buffer.data,bytes(attribute.array));
  assert.deepEqual(attribute.updateRanges,[]);
 };
}
for(const red of [false,true]){
 const variant=red?'hydraulic-cadillac':'cadillac';
 test(variant+' keeps independent suspension buffers for preview and gameplay renderers',async t=>{
  const stock=await model(red),copy=clone(stock),owned=cloneCadillacModel(stock);
  const panel=root=>root.getObjectByName('PanelReveals').geometry;
  assert.equal(panel(copy),panel(owned.model));
  const preview=fitCadillacPreview(copy,red),ride=new CadillacRide(owned.model,road,undefined,variant);
  t.after(()=>{preview.dispose();ride.dispose();owned.dispose();});
  const game=ride.runningGear,cardBuffers=suspensionBuffers(),gameBuffers=suspensionBuffers();
  assert.notEqual(panel(copy),panel(owned.model));
  const card=panel(copy).attributes,live=panel(owned.model).attributes;
  const full=['full',0,live.position.array.byteLength];
  const stride=live.position.itemSize*live.position.array.BYTES_PER_ELEMENT;
  for(const name of ['position','normal']){
   assert.notEqual(card[name].array.buffer,live[name].array.buffer);
   cardBuffers(card[name],full);gameBuffers(live[name],full);
  }
  // Leave opposite rotors pending in the two clones. One renderer can
  // consume its range while the other skips the draw.
  function turn(gear,i){
   gear.hubs[i].spin.rotation.x+=.25;gear.update();
   const {first,end}=gear.rest.batches.find(b=>b.joint===3*(i+1));
   return ['partial',first*stride,(end-first)*stride];
  }
  const front=turn(game,0),rear=turn(preview,3);
  for(const name of ['position','normal'])cardBuffers(card[name],rear);
  for(const name of ['position','normal'])gameBuffers(live[name],front);
  for(const name of ['position','normal'])cardBuffers(card[name]);
 });
 test(variant+' uploads a single suspension span across skipped draws, pauses and context recreation',async t=>{
  const scene=await model(red),ride=new CadillacRide(scene,road,undefined,variant);
  t.after(()=>ride.dispose());
  const gear=ride.runningGear,{position,normal}=scene.getObjectByName('PanelReveals').geometry.attributes;
  const rotor=i=>gear.rest.batches.find(b=>b.joint===3*(i+1));
  const spin=i=>{gear.hubs[i].spin.rotation.x+=.25;gear.update();};
  const front=rotor(0),rear=rotor(3),stride=position.itemSize*position.array.BYTES_PER_ELEMENT;
  const full=['full',0,position.array.byteLength];
  const span=(first,last=first)=>['partial',first.first*stride,(last.end-first.first)*stride];
  let upload=suspensionBuffers();
  function draw(expected){upload(position,expected);upload(normal,expected);}
  spin(3);draw(full);
  spin(0);draw(span(front));
  gear.update();draw();
  // Hidden for several updates. Both ends must survive even in reverse order.
  spin(3);spin(0);spin(0);gear.update();draw(span(front,rear));
  // A pass that only binds positions leaves the normals queued separately.
  spin(0);upload(position,span(front));spin(3);
  upload(position,span(rear));upload(normal,span(front,rear));
  gear.body.rotation.x=.03;gear.update();
  draw(span(gear.rest.batches[0],gear.rest.batches.at(-1)));
  spin(3);upload=suspensionBuffers();draw(full);
  spin(0);draw(span(front));draw();
 });
 test(variant+' leaves the source floor intact and releases the recessed floor on preview disposal',async()=>{
  const original=await model(red),preview=original.clone(true);
  const name=red?'Cadillac_Body_Mesh_6':'Coachwork_3';
  const trim=preview.getObjectByName(name),stock=original.getObjectByName(name).geometry;
  const positions=stock.attributes.position.array.slice();
  const fit=fitCadillacPreview(preview,red);
  const pan=trim.geometry;let released=0;
  pan.addEventListener('dispose',()=>released++);
  assert.notEqual(pan,stock);
  assert.equal(stock.index.count,pan.index.count);
  assert.notDeepEqual(pan.attributes.position.array,positions);
  assert.deepEqual(stock.attributes.position.array,positions);
  fit.dispose();
  assert.equal(released,1);
  assert.notEqual(trim.geometry,pan);
  assert.equal(original.getObjectByName(name).geometry,stock);
 });
 test(variant+' exposes the frame and tank while its axle, arms and springs stay connected',async t=>{
  const scene=await model(red),body=scene.getObjectByName(red?'ChassisGeometry':'SprungBody');
  const panel=body.getObjectByName('PanelReveals'),original=panel.geometry;
  const ride=new CadillacRide(scene,road,undefined,variant);
  t.after(()=>ride.dispose());
  ride.start();scene.updateMatrixWorld(true);
  const g=panel.geometry,{corners,chassis}=g.userData.suspension;
  const v=i=>vector().fromBufferAttribute(g.attributes.position,i);
  const middle=(start,n)=>{
   const sum=vector();for(let i=0;i<n;i++)sum.add(v(start+i));return sum.multiplyScalar(1/n);
  };
  const hubs=corners.map(c=>scene.getObjectByName((red?'HydraulicHub':'Hub')+c.name));
  const rear=hubs[2].position.z,front=hubs[0].position.z;
  assert((g.index.count-original.index.count)/3<=8000);
  const ray=new T.Raycaster();
  for(const [x,z,first,end] of [[0,rear,chassis.diff,Infinity],[.11,rear-.887,chassis.tank,chassis.pipes[0]],
   [.10,front,chassis.fixed,chassis.tank],[.581,rear-.93,chassis.pipes[1],chassis.feeds[1]]]){
   ray.set(body.localToWorld(new T.Vector3(x,-1,z)),new T.Vector3(0,1,0));
   const hit=ray.intersectObject(body,true)[0];
   assert(hit?.object===panel&&hit.face.a>=first&&hit.face.a<end,'blocked underside at '+x+', '+z);
  }
  const fixed=g.attributes.position.array.slice(chassis.fixed*3,chassis.axle*3);
  const rest=v(corners[0].coil);
  for(const sign of [-1,1]){
   ride.sim.pose.steering=sign*.43;
   road.height=x=>sign*Math.sign(x)*.07;
   try{ride.present(.02,0,true);}finally{road.height=()=>0;}
   scene.updateMatrixWorld(true);
   const local=p=>body.worldToLocal(p),world=p=>body.localToWorld(p);
   const left=hubs[2].getWorldPosition(vector()),right=hubs[3].getWorldPosition(vector());
   const axis=left.clone().sub(right).normalize(),centre=left.clone().lerp(right,.5);
   const start=world(middle(chassis.axle,10)),end=world(middle(chassis.axle+10,10));
   assert(start.clone().lerp(end,.5).distanceTo(centre)<1e-5);
   assert(end.clone().sub(start).normalize().dot(axis)>.99999,'solid axle spans both rear hubs');
   assert(v(corners[0].coil).distanceTo(rest)>.005);
   for(const [i,c] of corners.entries()){
    const hub=hubs[i],side=Math.sign(hub.position.x);
    const disc=local(hub.localToWorld(new T.Vector3(-side*.005,0,0)));
    assert(middle(c.stub+10,10).distanceTo(disc)<1e-5,c.name+' shaft misses hub disc');
    const outer=middle(c.arm+7,7);
    if(i<2){
     const knuckle=local(hub.localToWorld(new T.Vector3(-side*.123,-.073,0)));
     assert(outer.distanceTo(knuckle)<1e-5,c.name+' lower arm detached');
     assert(middle(c.arm,7).distanceTo(new T.Vector3(side*.397,.302,front-.115))<1e-5);
    }else assert(world(outer).distanceTo(centre.clone().addScaledVector(axis,side*.455))<1e-5);
    if(red){
     const mount=part=>local(scene.getObjectByName('Hydraulic_'+c.name+'_'+part+'Mount').getWorldPosition(vector()));
     const midpoint=mount('Chassis').lerp(mount('Hub'),.5);
     const wire=middle(c.coil,5);
     assert(Math.abs(midpoint.distanceTo(wire)-.042)<.0001,c.name+' spring lost its ram');
    }
   }
   assert.deepEqual(g.attributes.position.array.slice(chassis.fixed*3,chassis.axle*3),fixed);
  }
  assert.notEqual(g,original);
 });
}

test('the gold helix on every hydraulic corner is visible from below at all three heights',async t=>{
 const scene=await model(true),ride=new CadillacRide(scene,road,undefined,'hydraulic-cadillac');
 t.after(()=>ride.dispose());ride.start();
 const panel=scene.getObjectByName('PanelReveals'),g=panel.geometry,ray=new T.Raycaster();
 const gold=new T.Color(0xffcd62);
 for(const stance of ['cruise','raised','low']){
  ride.hydraulics.stance(stance);
  for(let j=0;j<80;j++)ride.present(1/60,0,true);
  scene.updateMatrixWorld(true);
  for(const [i,corner] of g.userData.suspension.corners.entries()){
   const {front,hub}=ride.hydraulics.hubs[i],eye=hub.position.clone();
   eye.x=Math.sign(eye.x)*(front?.16:.19);eye.y-=front?.17:.11;eye.z+=front?.012:-.235;
   hub.parent.localToWorld(eye);
   let visible=0;
   for(let j=corner.springStart+15;j<corner.springEnd-15;j+=10){
    const target=vector().fromBufferAttribute(g.attributes.position,j).applyMatrix4(panel.matrixWorld);
    ray.set(eye,target.sub(eye).normalize());
    const hit=ray.intersectObject(scene,true)[0];
    if(hit?.object!==panel||hit.face.a<corner.springStart||hit.face.a>=corner.springEnd)continue;
    const c=new T.Color().fromBufferAttribute(g.attributes.color,hit.face.a);
    if(Math.abs(c.g-gold.g)<1e-5&&Math.abs(c.b-gold.b)<1e-5)visible++;
   }
   assert(visible>0,corner.name+' hidden at '+stance);
  }
 }
});

test('all sixteen hydraulic poses clear the road and both steering locks clear the spring wire',async t=>{
 const scene=await model(true),ride=new CadillacRide(scene,road,undefined,'hydraulic-cadillac');
 t.after(()=>ride.dispose());
 const panel=scene.getObjectByName('PanelReveals'),g=panel.geometry;
 const position=g.attributes.position,toWheel=new T.Matrix4(),p=vector();
 let ground=Infinity,sidewall=Infinity;
 for(let mask=0;mask<16;mask++){
  ride.start();ride.hydraulics.stance('low');
  const keys=new Set(['KeyU','KeyO','KeyJ','KeyL'].filter((_,i)=>mask&(1<<i)));
  if(mask)keys.add('PageUp');
  for(let j=0;j<20;j++)ride.present(.1,0,false,keys);
  for(const [i,travel] of ride.hydraulics.diagnostics().travelM.entries())
   assert(Math.abs(travel-(mask&(1<<i)?.14:-.11))<.002,'actuator failed to reach target');
  for(const steering of [-.43,0,.43]){
   ride.sim.pose.steering=steering;ride.present(0,0,true);scene.updateMatrixWorld(true);
   ground=Math.min(ground,new T.Box3().setFromObject(panel,true).min.y);
   for(const [i,c] of g.userData.suspension.corners.entries()){
    toWheel.copy(ride.hydraulics.hubs[i].hub.matrixWorld).invert().multiply(panel.matrixWorld);
    for(let j=c.springStart;j<c.springEnd;j++){
     p.fromBufferAttribute(position,j).applyMatrix4(toWheel);
     const radius=Math.hypot(p.y,p.z);
     if(radius>=.1651&&radius<=.2676)sidewall=Math.min(sidewall,Math.abs(p.x)-.1025);
    }
   }
  }
 }
 assert(ground>0,'tank or pipe scraping the road');
 assert(Number.isFinite(sidewall)&&sidewall>0,'spring entered tire');
 t.diagnostic('Minimum clearance in 48 poses: '+(ground*1000).toFixed(2)+' mm above pavement and '+
  (sidewall*1000).toFixed(2)+' mm from the tire envelope.');
});
