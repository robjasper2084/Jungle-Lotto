import * as T from 'three';
import {DecalGeometry} from 'three/addons/geometries/DecalGeometry.js';
import {recolorHydroPixels} from './hydrofestTeams.mjs';
// All generated materials, textures and decals belong to this preview instance.
// Never mutate GLB source materials or textures shared with the baseline game.
export function createHydroTeamStyler(){
 const materials=new Set(),textures=new Set(),geometry=new Set(),paintCache=new WeakMap(),mapCache=new WeakMap(),numberCache=new Map();
 function teamMap(source,team){
  if(team.id==='blue-flame')return source;
  let variants=mapCache.get(source);if(!variants){variants=new Map();mapCache.set(source,variants);}
  if(variants.has(team.id))return variants.get(team.id);
  const image=source.image,w=image.width,h=image.height;if(!w||!h||w>2048||h>2048)throw Error('Unexpected livery map dimensions');
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h);pixels.data.set(recolorHydroPixels(pixels.data,team.id));ctx.putImageData(pixels,0,0);
  const tex=new T.CanvasTexture(canvas);tex.flipY=source.flipY;tex.colorSpace=source.colorSpace;tex.wrapS=source.wrapS;tex.wrapT=source.wrapT;tex.magFilter=source.magFilter;tex.minFilter=source.minFilter;tex.anisotropy=source.anisotropy;tex.offset.copy(source.offset);tex.repeat.copy(source.repeat);tex.center.copy(source.center);tex.rotation=source.rotation;tex.channel=source.channel;tex.matrixAutoUpdate=source.matrixAutoUpdate;tex.matrix.copy(source.matrix);
  textures.add(tex);variants.set(team.id,tex);return tex;
 }
 function paint(source,team,review){
  if(review?!/^Original blue flame paint/.test(source.name):!/^2084 (crimson marine paint|red accent paint)$/.test(source.name))return source;
  let variants=paintCache.get(source);if(!variants){variants=new Map();paintCache.set(source,variants);}
  if(variants.has(team.id))return variants.get(team.id);
  const material=source.clone();
  if(review&&source.map)material.map=teamMap(source.map,team);else material.color.setHex(team.color);
  material.needsUpdate=true;materials.add(material);variants.set(team.id,material);return material;
 }
 function numberMaterial(team){
  if(numberCache.has(team.id))return numberCache.get(team.id);
  const c=document.createElement('canvas');c.width=256;c.height=256;const x=c.getContext('2d');
  x.fillStyle='#10181e';x.fillRect(12,12,232,232);x.strokeStyle='#'+team.color.toString(16).padStart(6,'0');x.lineWidth=16;x.strokeRect(12,12,232,232);x.fillStyle='#fff';x.font='bold 156px system-ui';x.textAlign='center';x.textBaseline='middle';x.fillText(String(team.number),128,135);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;textures.add(tex);
  const mat=new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,side:T.FrontSide});
  materials.add(mat);numberCache.set(team.id,mat);return mat;
 }
 function style(root,team,review){
  const hull=[];root.updateMatrixWorld(true);
  root.traverse(o=>{if(!o.isMesh)return;const source=Array.isArray(o.material)?o.material:[o.material];if(review?o.name==='Hydroplane_Hull':source.some(m=>/^2084 (matte carbon fiber|crimson marine paint|red accent paint)$/.test(m.name)))hull.push(o);
   const mats=source.map(m=>paint(m,team,review));o.material=Array.isArray(o.material)?mats:mats[0];
  });
  // Project onto the actual sponson surface, not a floating label. If a
  // reference mesh misses, keep the HUD number and report the missing decal.
  let decals=0;const ray=new T.Raycaster(),orientation=new T.Euler(-Math.PI/2,0,0),size=new T.Vector3(.78,1.1,.20);
  for(const sign of [-1,1]){
   ray.set(new T.Vector3(sign*1.48,5,1.85),new T.Vector3(0,-1,0));
   const hit=ray.intersectObjects(hull,false)[0];if(!hit)continue;
   const geo=new DecalGeometry(hit.object,hit.point,orientation,size);if(!geo.attributes.position?.count){geo.dispose();continue;}
   const m=new T.Mesh(geo,numberMaterial(team));m.name='Hydrofest number '+team.number;m.renderOrder=2;root.add(m);geometry.add(geo);decals++;
  }
  return decals;
 }
 return {style,dispose(){for(const g of geometry)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();geometry.clear();materials.clear();textures.clear();}};
}
