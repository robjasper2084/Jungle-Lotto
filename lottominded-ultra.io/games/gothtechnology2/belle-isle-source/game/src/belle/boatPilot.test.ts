import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Quaternion,SkinnedMesh,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {fitArmoredGloves} from '../../runtime/ride-core/src/armoredGloves.ts';
import {fitBoatPilot} from './boatPilot.ts';

async function asset(path:string){
 const bytes=readFileSync(new URL(path,import.meta.url));
 const loader=new GLTFLoader();
 // Preserve the real mesh, inverse binds and animation tracks in Node.
 loader.register(parser=>{
  parser.json.materials=parser.json.materials.map((m:{name:string})=>({name:m.name}));
  return {name:'PilotGeometry'};
 });
 return loader.parseAsync(new Uint8Array(bytes).buffer,'');
}
for(const ski of [false,true])test((ski?'jet ski':'offshore helm')+' keeps both gloves fitted through full steering lock',async()=>{
 const {scene:group}=await asset(ski?'./jet-ski.glb':'../../public/belle/vehicles/speedboat.glb');
 const {scene:rider,animations}=await asset('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb');
 const wheel=group.getObjectByName('Helm_Wheel')!,hip=group.getObjectByName('Driver_Hip')!;
 fitArmoredGloves(rider);
 rider.scale.setScalar(ski?.94:.82);group.add(rider);group.updateMatrixWorld(true);
 const pilot=fitBoatPilot(rider,hip,wheel,animations,ski);assert(pilot);
 const prev=new Map<string,Quaternion>();
 for(let i=-40;i<=40;i++){
  const angle=i/40*.85*(ski?.49:1);
  group.position.set(120,3.2,-410);group.rotation.set(.1,.7,.14,'YXZ');
  wheel.rotation[ski?'y':'z']=angle;
  group.updateMatrixWorld(true);pilot.grip();group.updateMatrixWorld(true);
  for(const [side,sign] of [['Left',1],['Right',-1]] as const){
   const bone=(name:string)=>rider.getObjectByName(side+name)!;
   const position=(name:string)=>bone(name).getWorldPosition(new Vector3());
   const hand=bone('Hand'),wrist=position('Hand');
   const palm=wheel.worldToLocal(hand.localToWorld(new Vector3(0,ski?.076:.075,ski?.034:.032)));
   const target=ski?new Vector3(sign*.297,.0325,-.0295):new Vector3(sign*.18,0,0).applyAxisAngle(new Vector3(0,0,1),-angle*.55);
   assert(palm.distanceTo(target)<.001,'grip drift');
   assert(wrist.clone().sub(position('ForeArm')).angleTo(position('HandMiddle1').sub(wrist))<.66,'folded wrist');
   if(prev.has(side))assert(hand.quaternion.angleTo(prev.get(side)!)<.12,'wrist snap');
   prev.set(side,hand.quaternion.clone());
   if(i%40)continue;
   // Sample the fitted skin as well as its anchor so a fist cannot close
   // through the actual tube, or float above its surface.
   const mesh=bone('ArticulatedGlove');assert(mesh instanceof SkinnedMesh);
   const tangent=new Vector3(1,sign*.006,-sign*.303).normalize();
   let clearance=Infinity;
   for(let n=0;n<mesh.geometry.attributes.position.count;n++){
    const p=wheel.worldToLocal(mesh.getVertexPosition(n,new Vector3()).applyMatrix4(mesh.matrixWorld));
    const distance=ski?p.sub(target).cross(tangent).length():Math.hypot(Math.hypot(p.x,p.y)-.18,p.z);
    clearance=Math.min(clearance,distance-(ski?.025:.018));
   }
   assert(Math.abs(clearance)<.004,side+' glove clearance '+clearance);
  }
 }
 pilot.dispose();
 assert(!group.getObjectByName('Helm pedestal'));
});
