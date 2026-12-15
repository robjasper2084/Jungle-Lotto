import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {partitionChrysler,chryslerCabin} from './chryslerCabin.mjs';
import {tagChryslerWheelDiscs} from './roadCars.mjs';

const bytes=readFileSync(new URL('./vehicles/chrysler-cabin.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const data=JSON.parse(readFileSync(new URL('./loadingShots/chrysler.json',import.meta.url)));
const unpack=(v,Type)=>{
  const b=gunzipSync(Buffer.from(v,'base64'));
  return new Type(b.buffer,b.byteOffset,b.byteLength/4);
};
const [v,f]=data.levels[0];
const positions=new T.InterleavedBuffer(unpack(v,Float32Array),9);
const geometry=new T.BufferGeometry();
geometry.setAttribute('position',new T.InterleavedBufferAttribute(positions,3,0));
geometry.setIndex(new T.BufferAttribute(unpack(f,Uint32Array),1));
const parts=partitionChrysler(geometry,data.playerParts);

test('Chrysler wheel discs rotate without stretching the wheel wells at every detail level',()=>{
  for(const [vertices,indices] of data.levels){
    const buffer=new T.InterleavedBuffer(unpack(vertices,Float32Array),9);
    const position=new T.InterleavedBufferAttribute(buffer,3,0);
    const role=new T.InterleavedBufferAttribute(buffer,1,6);
    const original=Array.from({length:position.count},(_,i)=>role.getX(i));
    tagChryslerWheelDiscs({position,role});
    const wheel=new Uint8Array(position.count),discs=[0,0,0,0];
    for(let i=0;i<position.count;i++){
      if(![7,8,16].includes(role.getX(i)))continue;
      const x=position.getX(i),z=position.getZ(i);
      const radius=Math.hypot(position.getY(i)-.389,z-(z>0?1.655:-1.528));
      const corner=(x>0?1:0)+(z>0?2:0);
      wheel[i]=corner+1;
      assert.ok(radius<=.3901,'moving geometry stays within the tire');
      if(original[i]===0){
        assert.ok(radius<=.2641&&Math.abs(x)>.918);
        discs[corner]++;
      }
    }
    assert.ok(discs.every(n=>n>0&&n===discs[0]),'all four disc backings follow their rims');
    const faces=unpack(indices,Uint32Array);
    for(let i=0;i<faces.length;i+=3){
      const part=wheel[faces[i]];
      assert.ok(part===wheel[faces[i+1]]&&part===wheel[faces[i+2]],'a triangle cannot span moving and fixed parts');
    }
  }
});

test('300C player panels are an exact partition of the original traffic batch',()=>{
  const labels=new Uint8Array(geometry.index.count);
  for(const [i,runs] of data.playerParts.entries()){
    assert.equal(parts[i].attributes.position,geometry.attributes.position);
    for(const [offset,count] of runs){
      assert.equal(offset%3,0);assert.equal(count%3,0);
      for(let j=offset;j<offset+count;j++)labels[j]++;
    }
  }
  assert.ok(labels.every(n=>n===1));
  for(const [i,g] of parts.entries()){
    // BufferGeometry.computeBoundingBox visits the entire shared position
    // attribute. Only the vertices referenced by this part describe its fit.
    const box=new T.Box3(),point=new T.Vector3();
    for(const index of g.index.array)box.expandByPoint(point.fromBufferAttribute(g.attributes.position,index));
    assert.ok(g.index.count>0);
    if(i%2){
      assert.ok(box.min.x>.5&&box.min.z>-.37&&box.max.z<1.02);
    }
    if(i>=2)assert.ok(box.min.y>1);
    if(i===2)assert.ok(box.min.x<0,'windscreen stays fixed');
    if(i===3)assert.ok(box.max.z<.85,'door glass excludes windscreen');
  }
});

test('300C steering, selector and door trim have independent transforms on each clone',()=>{
  const door=new T.Group();door.position.set(.88,.87,.97);
  const cab=chryslerCabin(scene,door,parts.slice(2));
  const wheel=cab.root.getObjectByName('WheelRim'),lever=cab.root.getObjectByName('Selector');
  const liner=door.getObjectByName('DriverTrim');
  assert.ok(door.getObjectByName('DriverGlass'));
  assert.ok(liner.geometry.hasAttribute('color'));
  assert.equal(liner.getWorldPosition(new T.Vector3()).length(),0);
  door.rotation.y=-1.03;
  assert.ok(liner.getWorldPosition(new T.Vector3()).x>.6);
  for(const [gear,z] of [['P',.34],['R',.284],['N',.23],['D',.18]]){
    cab.update({steering:.12},1/60,gear,{}, {},true);
    assert.ok(Math.abs(lever.position.z-z)<1e-6);
    assert.ok(Math.abs(wheel.rotation.z+.84)<1e-6);
  }
  cab.update({steering:-.1},1/60,'P',{}, {},false);
  assert.ok(wheel.rotation.z>0&&lever.position.z>.18&&lever.position.z<.34);
  assert.equal(scene.getObjectByName('WheelRim').rotation.z,0);
  assert.ok(scene.getObjectByName('DriverTrim'));
  cab.dispose();
});

test('all paint LODs have finite unit normals and valid triangle indices',()=>{
  assert.equal(data.levels.length,3);
  for(const [p,i] of data.levels){
    const a=unpack(p,Float32Array),indices=unpack(i,Uint32Array);
    assert.equal(a.length%9,0);assert.equal(indices.length%3,0);
    assert.ok(indices.every(j=>j<a.length/9));
    for(let j=0;j<a.length;j+=9)if(a[j+6]===1){
      assert.ok(Math.abs(Math.hypot(a[j+3],a[j+4],a[j+5])-1)<.001);
    }
  }
});

test('300C close-up grille has one recessed screen, a bevel and the original wing badge',()=>{
  const a=unpack(v,Float32Array);
  const screen=[],surround=[],badge=[];
  for(let i=0;i<a.length;i+=9){
    const [x,y,z,nx,ny,nz,role]=a.subarray(i,i+7);
    if(z<2.34||Math.abs(x)>.48||y<.45||y>.91)continue;
    if(role===12)badge.push(z);
    if(role===14)screen.push(z);
    if(role===15){
      assert.ok(Math.abs(Math.hypot(nx,ny,nz)-1)<.001);
      surround.push(z);
    }
    if(role===3)assert.ok(z<2.47,'no raised bars protrude through the screen');
  }
  assert.ok(screen.length&&surround.length&&badge.length);
  assert.ok(Math.max(...screen)<Math.min(...badge));
  assert.ok(Math.max(...surround)>Math.max(...screen)+.015);
  assert.ok(Math.min(...surround)<Math.min(...screen)-.06);
});

test('300C outer door fields carry continuous unit normals across both sides',()=>{
  const a=unpack(v,Float32Array);
  for(const side of [-1,1]){
    const bands=new Map();
    for(let i=0;i<a.length;i+=9){
      const [x,y,z,nx,ny,nz,role]=a.subarray(i,i+7);
      if(role!==1||x*side<.874||nx*side<.85||Math.abs(z)>.915||y<.43||y>.81)continue;
      const band=Math.round(y*1000);
      if(!bands.has(band))bands.set(band,[]);
      bands.get(band).push([z,ny]);
    }
    let checked=0;
    for(const samples of bands.values()){
      const zs=samples.map(([z])=>z);
      // The pillar is at z = -.23. Require samples inside both panels.
      if(Math.min(...zs)>-.60||Math.max(...zs)<.05)continue;
      const ys=samples.map(([,ny])=>ny);
      assert.ok(Math.max(...ys)-Math.min(...ys)<.025);
      checked++;
    }
    assert.ok(checked>=4,'both doors share the same curvature guide');
  }
});

import {chryslerBody} from './chryslerBody.mjs';

test('300S opens the trimmed doors and audio deck, lifts then slides the sunroof and closes for departure',()=>{
 const base=geometry.clone();
 base.setAttribute('normal',new T.InterleavedBufferAttribute(positions,3,3));
 const sections=partitionChrysler(base,data.sportParts);
 assert.equal(sections.length,12);
 const root=new T.Group(),hinge=new T.Group(),cab=chryslerCabin(scene,hinge,sections.slice(2,4));
 root.add(hinge,cab.root);
 const system=chryslerBody(root,sections,new T.MeshStandardMaterial(),cab.root);
 const deck=root.getObjectByName('300S · twin subwoofer installation');
 const roof=system.controls.roof.pivot,origin=roof.position.clone();
 assert.equal(deck.visible,false);
 for(const k of Object.keys(system.controls))system.toggle(k);
 system.update(.085,false);
 assert(roof.position.y>origin.y);
 assert.equal(roof.position.z,origin.z);
 assert.equal(deck.visible,true);
 system.update(2,false);
 const pose=system.snapshot();
 assert(pose.frontRight.angle>1&&pose.rearRight.angle>1&&pose.rearLeft.angle<-1&&pose.trunk.angle>1.2);
 assert(Math.abs(roof.position.z-origin.z+.634)<.001);
 assert(system.audioAnchor.getWorldPosition(new T.Vector3()).z<-2);
 system.closeAll(false);system.update(2,false);
 assert(!system.held&&system.snapshot().roof.open&&!deck.visible);
 system.reset();assert(roof.position.equals(origin));
 system.dispose();
});
