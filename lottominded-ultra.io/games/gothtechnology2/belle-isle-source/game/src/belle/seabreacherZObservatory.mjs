import * as T from 'three';
import {createSeabreacherZHabitatVisual} from './seabreacherZVisual.mjs';
import {furnishZHabitat} from './seabreacherZInteriors.mjs';
import {RIVER_DOME,stationContact} from './seabreacherZRiverStation.mjs';

// Query only the close, rendered school instances already owned by the river.
// The previous completed frame is sufficient for a low-frequency lamp sensor.
export function nearbyFish(pools,p){
 if(!pools)return false;
 for(const pool of pools){
  if(!pool.visible||!pool.count)continue;
  const a=pool.instanceMatrix.array;
  for(let i=12;i<pool.count*16;i+=16){
   if((a[i]-p.x)**2+(a[i+1]+p.depth)**2+(a[i+2]-p.z)**2<=49)return true;
  }
 }
 return false;
}

export function createObservatory(scene){
 const habitat=createSeabreacherZHabitatVisual(),root=habitat.root;
 root.name='Boat Club • River Observatory';
 root.position.set(RIVER_DOME.x,-RIVER_DOME.depth,RIVER_DOME.z);
 root.rotation.y=RIVER_DOME.heading;
 furnishZHabitat(root);
 // Keep the standoff visible through the collar from the observation deck.
 // Only customize this instance. The independent dive lab keeps its model.
 const collar=root.getObjectByName('Dock tunnel');
 collar.geometry.dispose();
 collar.geometry=new T.CylinderGeometry(.42,.42,.65,32,1,true).rotateX(Math.PI/2);
 collar.material=collar.material.clone();collar.material.side=T.DoubleSide;
 for(const part of root.children)if(part.name==='Canopy support rib')part.rotation.y+=Math.PI/4;
 const metal=new T.MeshStandardMaterial({color:0x385861,metalness:.46,roughness:.48});
 const marker=new T.MeshBasicMaterial({color:0x62ffe4,toneMapped:false});
 const amber=new T.MeshBasicMaterial({color:0xffb863,toneMapped:false});
 const add=(name,geometry,material,x,y,z)=>{
  const mesh=new T.Mesh(geometry,material);mesh.name=name;mesh.position.set(x,y,z);root.add(mesh);return mesh;
 };
 // The existing collar sits 72 cm above its base. Mount the base on the bed.
 add('Ballasted foundation',new T.CylinderGeometry(1.75,2.28,1.58,32),metal,0,-.78,0);
 const ring=new T.TorusGeometry(2.09,.028,6,56).rotateX(Math.PI/2);
 add('Station perimeter',ring,marker,0,.39,0);
 add('Entry beacon',new T.TorusGeometry(.36,.036,8,36),amber,0,.72,2.45);
 add('Inner collar',new T.TorusGeometry(.42,.028,8,36),metal,0,.72,1.755);
 add('Deck light',new T.TorusGeometry(1.13,.011,6,56).rotateX(Math.PI/2),marker,0,.327,0);
 const rail=new T.CylinderGeometry(.04,.04,1.65,8);
 const lamp=new T.CylinderGeometry(.058,.058,.35,8);
 for(const side of [-1,1]){
  add('Dock guide',rail,metal,side*.93,.23,1.90);
  add('Dock guide lamp',lamp,marker,side*.93,1.15,1.90);
 }
 // Reuse the cabin's monitors. Draw only when the pilot is inside the dome.
 const canvas=document.createElement('canvas');canvas.width=384;canvas.height=192;
 const pen=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 const display=new T.MeshBasicMaterial({map:texture,toneMapped:false});
 const screen=new T.PlaneGeometry(.49,.245);
 add('Dock monitor',screen,display,0,.74,-1.47);
 for(const side of [-1,1]){
  const panel=add('Observation monitor',screen,display,side*1.28,.92,-.88);
  panel.rotation.y=-side*1.18;
 }
 let nextUpdate=-Infinity;
 const sin=Math.sin(RIVER_DOME.heading),cos=Math.cos(RIVER_DOME.heading);
 root.updateMatrixWorld(true);scene.add(root);
 return {
  root,
  view(walk,camera,aim,s,clock){
   if(clock>=nextUpdate){
    nextUpdate=clock+.5;
    pen.fillStyle='#08232d';pen.fillRect(0,0,384,192);
    pen.fillStyle='#8ff6db';pen.font='600 25px system-ui';pen.fillText('BOAT CLUB',18,37);
    pen.fillStyle='#fff';pen.font='bold 51px system-ui';pen.fillText(s.pose.depth.toFixed(2)+' m',18,107);
    pen.fillStyle='#8ff6db';pen.font='23px system-ui';pen.fillText('O₂ '+Math.round(s.oxygen*100)+'%    Power '+Math.round(s.battery*100)+'%',18,162);
    texture.needsUpdate=true;
   }
   camera.position.set(RIVER_DOME.x+cos*walk.x+sin*walk.z,-RIVER_DOME.depth+1.29,RIVER_DOME.z-sin*walk.x+cos*walk.z);
   const heading=RIVER_DOME.heading+walk.heading;
   aim.set(camera.position.x+Math.sin(heading)*5,camera.position.y-.55,camera.position.z+Math.cos(heading)*5);
   camera.fov=77;
  },
  clip(origin,point){
   const t=stationContact(origin,point,.18,.18);
   if(t!==null)point.lerp(origin,1-Math.max(0,t-.015));
  },
  dispose(){texture.dispose();habitat.dispose();}
 };
}
