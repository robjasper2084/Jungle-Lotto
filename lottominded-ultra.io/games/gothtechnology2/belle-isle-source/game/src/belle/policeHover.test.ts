import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {equipPoliceHover} from './policeHover.ts';
import {hoverPatrolControls} from './hoverPatrolControls.ts';
import {mountGlass,mounts} from './mirrorMounts.ts';

function bike(){
 const model=new T.Group(),root=new T.Group();
 root.name='HoverBikeRoot';root.scale.setScalar(.75);model.add(root);
 const material=new T.MeshStandardMaterial();
 material.name='Higgsfield_Bike_PBR';
 const frame=new T.Mesh(new T.BoxGeometry(),material);
 const rider=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
 rider.name='HeroRoot';root.add(frame,rider);
 return {model,root,frame,rider};
}
function lamp(root:T.Object3D,color:string){
 const mesh=root.getObjectByName('517 • '+color+' strobes');
 assert(mesh instanceof T.Mesh&&mesh.material instanceof T.MeshStandardMaterial);
 return mesh.material as T.MeshStandardMaterial;
}

test('DPD 517 fits four batches and a single-pass windscreen, then restores civilian materials',()=>{
 const {model,root,frame,rider}=bike(),original=frame.material,pilot=rider.material;
 const other=frame.clone(),kit=equipPoliceHover(model);
 assert.notEqual(frame.material,original);
 assert.equal(other.material,original);
 assert.equal(rider.material,pilot);
 const group=root.getObjectByName('Detroit Police • Air Patrol 517');
 assert(group);assert.equal(group.parent,root);assert.equal(group.children.length,5);
 root.updateMatrixWorld(true);
 const bounds=new T.Box3().setFromObject(group,true);
 assert(bounds.min.y>0&&bounds.max.y>1.58&&bounds.max.y<1.63&&bounds.max.z>1.32&&bounds.max.z<1.4);
 assert(bounds.min.x>-.65&&bounds.max.x<.65);
 const disposed:string[]=[];
 for(const part of group.children){
  assert(part instanceof T.Mesh);
  for(const key of ['position','normal','uv','color']){
   assert(part.geometry.attributes[key].array.every(Number.isFinite));
  }
  part.geometry.addEventListener('dispose',()=>disposed.push(part.name));
 }
 kit.dispose();
 assert.equal(disposed.length,5);assert.equal(frame.material,original);
 assert.equal(group.parent,null);assert.equal(root.children.length,2);
});

test('517 has a tapered nose, narrowing tail and swept screen while retaining its bar mount',()=>{
 const {model,root}=bike(),red=new T.MeshStandardMaterial({color:0x9e1425});
 const bar=new T.Mesh(new T.BoxGeometry(),red);bar.name='Flight handlebar';root.add(bar);
 const kit=equipPoliceHover(model);
 const shell=root.getObjectByName('517 • push bars, fairings and cases') as T.Mesh;
 const points=shell.geometry.attributes.position;
 function width(z:number){
  let maximum=0;
  for(let i=0;i<points.count;i++)if(Math.abs(points.getZ(i)-z)<.034&&points.getY(i)>.78)
   maximum=Math.max(maximum,Math.abs(points.getX(i)));
  assert(maximum>0);return maximum;
 }
 assert(width(1.54)<.6*width(.54));
 assert(width(-1.59)<.65*width(-1.16));
 const shield=root.getObjectByName('517 • curved road shield') as T.Mesh;
 const glass=shield.geometry.attributes.position;
 let bottom=0,top=0;
 for(let i=0;i<glass.count;i++){
  if(glass.getY(i)<1.22)bottom=Math.max(bottom,glass.getZ(i));
  if(glass.getY(i)>2.08)top=Math.max(top,glass.getZ(i));
 }
 assert(top>0&&bottom-top>.36);
 assert.notEqual(bar.material,red);
 kit.dispose();assert.equal(bar.material,red);assert.equal(bar.parent,root);
});

test('the curved road shield covers the forward view without clipping any mirrors or the LCD',()=>{
 const {model,root}=bike(),kit=equipPoliceHover(model),mirrors=mountGlass(model,'hoverbike');
 const group=root.getObjectByName('Detroit Police • Air Patrol 517')!;
 const shield=group.getObjectByName('517 • curved road shield');
 assert(shield instanceof T.Mesh&&shield.material.transparent&&shield.material.forceSinglePass);
 assert.equal(shield.material.depthWrite,false);
 const tint=shield.geometry.getAttribute('color');
 for(let i=0;i<tint.count;i++)assert(tint.getW(i)>.09&&tint.getW(i)<.4);
 // CockpitLcd places its active face 19 mm in front of the housing.
 const lcd=new T.Group();lcd.position.set(0,1.57,.5);
 lcd.rotation.set(-Math.atan2(.55,.84),Math.PI,0,'YXZ');root.add(lcd);
 model.updateMatrixWorld(true);
 const eye=new T.Vector3(...mounts.hoverbike.eye),ray=new T.Raycaster(eye,new T.Vector3(0,0,1));
 assert.deepEqual(ray.intersectObject(group).map(hit=>hit.object.name).filter((n,i,a)=>a.indexOf(n)===i),[shield.name]);
 function clear(target:T.Object3D,width:number,height:number,z:number){
  for(let i=-4;i<=4;i++)for(let j=-2;j<=2;j++){
   const direction=new T.Vector3(i*width/8,j*height/4,z).applyMatrix4(target.matrixWorld).sub(eye);
   ray.far=direction.length()+.03;
   ray.set(eye,direction.normalize());
   assert.equal(ray.intersectObject(group).length,0,target.name+' at '+i+','+j);
  }
 }
 for(const pane of mirrors.glass)clear(pane,pane.geometry.parameters.width,pane.geometry.parameters.height,0);
 clear(lcd,.444,.333,.019);
 kit.dispose();mirrors.dispose();
});

test('DPD strobes alternate independently per rider, respect reduced motion and switch completely off',()=>{
 const a=bike(),b=bike(),kitA=equipPoliceHover(a.root),kitB=equipPoliceHover(b.root);
 const red=lamp(a.root,'red'),blue=lamp(a.root,'blue');
 kitA.update(0,true);
 assert(blue.emissiveIntensity>red.emissiveIntensity);
 assert.equal(lamp(b.root,'blue').emissiveIntensity,0);
 kitA.update(.32,true);
 assert(red.emissiveIntensity>blue.emissiveIntensity);
 for(const seconds of [0,.2,.32,.54,88]){
  kitA.update(seconds,true,true);
  assert.equal(red.emissiveIntensity,1);assert.equal(blue.emissiveIntensity,1);
 }
 kitA.update(.36,false,true);
 assert.equal(red.emissiveIntensity,0);assert.equal(blue.emissiveIntensity,0);
 kitA.dispose();kitB.dispose();
});

test('police bikes keep separate sirens and pause their flashes without advancing the timer',()=>{
 const a=bike(),b=bike(),one=hoverPatrolControls(a.model),two=hoverPatrolControls(b.model);
 one.action('beacon');one.action('wail');one.update(0,true,false,false);
 assert.equal(one.siren,1);assert.equal(one.lights,true);
 assert.equal(two.siren,0);assert.equal(two.lights,false);
 const red=lamp(a.root,'red'),blue=lamp(a.root,'blue');
 assert(blue.emissiveIntensity>red.emissiveIntensity);
 one.update(.32,true,true,false);
 assert(blue.emissiveIntensity>red.emissiveIntensity);
 one.update(.32,true,false,false);
 assert(red.emissiveIntensity>blue.emissiveIntensity);
 one.action('yelp');assert.equal(one.siren,2);
 one.action('yelp');assert.equal(one.siren,0);
 two.action('wail');
 one.action('beacon');one.update(0,false,false,false);
 assert.equal(red.emissiveIntensity,0);assert.equal(blue.emissiveIntensity,0);
 assert.equal(two.siren,1);
 two.update(0,false,false,false);assert.equal(two.siren,0);
 one.dispose();two.dispose();
});

test('remote patrol updates honor steady lights and reset after signal loss or disposal',()=>{
 const a=bike(),remote=hoverPatrolControls(a.model);
 remote.updateRemote(.1,true,2,20,true);
 assert.equal(remote.siren,2);assert.equal(remote.lights,true);
 assert.equal(lamp(a.root,'blue').emissiveIntensity,1);
 assert.equal(lamp(a.root,'red').emissiveIntensity,1);
 remote.updateRemote(.1,true,5,20,false);assert.equal(remote.siren,0);
 remote.quiet();
 assert.equal(lamp(a.root,'blue').emissiveIntensity,0);
 assert.equal(lamp(a.root,'red').emissiveIntensity,0);
 remote.dispose();remote.dispose();
 remote.action('wail');remote.updateRemote(.1,true,1,20,false);
 assert.equal(remote.siren,0);assert.equal(remote.lights,false);
 assert.equal(a.root.children.length,2);
});
