import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {ParkMap} from './terrain.ts';
import {finishBridgeMaterial} from './bridgeMaterialFinish.ts';

/** The outer concrete face joins the original open arch ribs to the deck.
 * Open spandrel windows preserve cross-river views through the spans. */
export function addMacArthurSpandrels(root:T.Object3D,bridge:ParkMap['bridge']){
 const {a,b,length}=bridge,arches=bridge.arches??19,span=length/arches;
 const along=new T.Vector3(b[0]-a[0],0,b[1]-a[1]).normalize();
 const basis=new T.Matrix4().makeBasis(along,new T.Vector3(0,1,0),new T.Vector3(-along.z,0,along.x));
 basis.setPosition(a[0],0,a[1]);
 const pieces:T.BufferGeometry[]=[];
 const deck=(s:number)=>6+4*Math.sin(Math.PI*s/length)-.26;
 for(let bay=0;bay<arches;bay++){
  const start=bay*span;
  const soffit=(t:number)=>.77+(deck(start+span*.5)-1.50)*4*t*(1-t);
  const face=new T.Shape();
  face.moveTo(start,soffit(0));
  for(let j=1;j<=24;j++){const t=j/24;face.lineTo(start+t*span,soffit(t));}
  face.lineTo(start+span,deck(start+span));face.lineTo(start,deck(start));face.closePath();
  for(const end of [false,true])for(const [lo,hi] of [[.055,.108],[.14,.238],[.275,.35]]){
    const left=end?1-hi:lo,right=end?1-lo:hi;
    const x=start+left*span,x2=start+right*span;
    const low=soffit(left)+.64,low2=soffit(right)+.64,top=deck(x)-.32,top2=deck(x2)-.32;
    if(Math.min(top-low,top2-low2)<.15)continue;
    const slot=new T.Path();slot.moveTo(x,low);slot.lineTo(x,top);slot.lineTo(x2,top2);slot.lineTo(x2,low2);slot.closePath();
    face.holes.push(slot);
  }
  for(const offset of [-12.34,12.13]){
   const skin=new T.ExtrudeGeometry(face,{depth:.21,bevelEnabled:false});pieces.push(skin.translate(0,0,offset));
  }
 }
 // Rounded cutwater noses descend below the variable river surface.
 for(let pier=1;pier<arches;pier++)for(const side of [-1,1]){
  const profile=[[1.77,-.52],[2.02,.05],[2.0,.60],[1.82,.95],[1.49,1.1],[0,1.1]];
  const shoe=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),16).toNonIndexed();
  pieces.push(shoe.scale(1,1,.67).translate(pier*span,0,side*12.42));
 }
 const geometry=mergeGeometries(pieces)!;
 for(const g of pieces)g.dispose();
 geometry.applyMatrix4(basis);geometry.computeBoundingSphere();
 const material=finishBridgeMaterial(new T.MeshStandardMaterial({color:0xbcbab0}),'aged-concrete');
 const mesh=new T.Mesh(geometry,material);
 mesh.name='MacArthur outer spandrel arches and cutwaters';mesh.castShadow=true;mesh.receiveShadow=true;
 root.add(mesh);
}
