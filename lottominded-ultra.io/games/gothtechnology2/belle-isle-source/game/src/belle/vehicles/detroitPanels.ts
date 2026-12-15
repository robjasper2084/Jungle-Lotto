import * as T from 'three';

// Coordinates in metres, before the common Jetson scale. Geometry follows the
// lower tub, independently of the moving canopy, yaw arms and landing feet.
const crest=new URL('../hulls/detroit-1701.webp',import.meta.url).href;
const mascot=new URL('../hulls/detroit-mascot.webp',import.meta.url).href;
export function detroitPanels(frame:T.Object3D,emblem:T.Texture,character:T.Texture){
 const group=new T.Group();group.name='Detroit 1701 · flight livery';frame.add(group);
 const enamel=(hex:number,map:T.Texture|null=null)=>new T.MeshStandardMaterial({color:hex,map,roughness:map?.57:.28,
  metalness:map?.04:.58,side:T.DoubleSide,emissiveMap:map,emissive:map?0x686868:0x000000});
 const logo=enamel(0xffffff,emblem),figure=enamel(0xffffff,character),amber=enamel(0xf6ad42),blue=enamel(0x184a86),red=enamel(0xb71c37);
 type Pos=(s:number,t:number)=>number[];
 function surface(label:string,m:T.Material,loc:Pos,uv=[0,0,1,1],cols=10,rows=4){
  const v:number[]=[],f:number[]=[],st:number[]=[];
  for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){
   const s=x/cols,t=y/rows,i=v.length/3;
   v.push(...loc(s,t));st.push(uv[0]+(uv[2]-uv[0])*s,uv[1]+(uv[3]-uv[1])*t);
   if(x*y)f.push(i-cols-2,i-cols-1,i,i-cols-2,i,i-1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setAttribute('uv',new T.Float32BufferAttribute(st,2));
  geo.setIndex(f);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,m);mesh.name='Detroit decal '+label;group.add(mesh);
 }
 for(const sign of [-1,1]){
  const side=(z:number,y:number,offset=0)=>[sign*(.379+.012*Math.cos(3*z)+offset-.048*Math.pow((y-.50)/.32,2)),y,z];
  surface('skyline',logo,(s,t)=>side(.17-sign*(s-.5)*.57,.24+t*.374),[.12,.28,.88,.78]);
  surface('mascot',figure,(s,t)=>side(-.275-sign*(s-.5)*.315,.24+t*.374),[.10,.08,.90,.88]);
  for(const [y,m,height] of [[.223,amber,.015],[.612,blue,.024],[.638,red,.009]] as const)
   surface('tub stripe',m,(s,t)=>side(-.435+s*.89,y+t*height+Math.max(0,s-.82)*.105,.001),undefined,18,1);
  // Swept pinstripes on the outer battery fairing.
  for(const [h,m] of [[.574,blue],[.602,amber],[.632,red]] as const)
   surface('tail flash',m,(s,t)=>[sign*(.408-.026*s),h+.117*s+.022*t*(1-s),-.465-.618*s],undefined,4,1);
 }
 // Wrap the front shield and the rear service panel. All texture coordinates
 // are read from the original two supplied images. Neither side reads backward.
 surface('nose',logo,(s,t)=>[(s-.5)*(.385+t*.13),.444+.126*t-.013*Math.pow(2*s-1,2),1.218-.313*t-.027*Math.pow(2*s-1,2)],[.115,.26,.885,.797]);
 surface('rear',figure,(s,t)=>[(.5-s)*(.34+.04*t),.295+.392*t,-1.032-.163*t+.029*Math.pow(2*s-1,2)],[.127,.087,.873,.873]);
 for(const sign of [-1,1]){
  surface('nose edging',amber,(s,t)=>[sign*(.1925+.065*t+.012*s),.431+.126*t,1.191-.313*t],undefined,1,2);
  surface('tail edging',blue,(s,t)=>[sign*(.17+.02*t+.019*s),.295+.392*t,-1.003-.163*t],undefined,1,2);
 }
 // Close the fairings into the frame with bevelled returns.
 for(const side of [-1,1]){
  surface('rear fairing',blue,(s,t)=>[side*(.17+.02*t+.019),.295+.392*t,-1.003-.163*t+.43*s],undefined,1,3);
  surface('lower fairing',blue,(s,t)=>[side*(.189-.181*s),.295,-1.003+.43*t],undefined,1,2);
  surface('side rail',amber,(s,t)=>[side*(.379+.012*Math.cos(3*(-.435+.89*s))-.048*Math.pow(-.26/.32,2)-.06*t),.24,-.435+.89*s],undefined,10,1);
  surface('nose bevel',blue,(s,t)=>[side*(.204+.065*t),.431+.126*t-.06*s,1.191-.313*t-.11*s],undefined,1,3);
 }
 return {group,dispose(){group.removeFromParent();group.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose();});
  for(const m of [logo,figure,amber,blue,red])m.dispose();}};
}
export function installDetroit(model:T.Object3D){
 const frame=model.getObjectByName('JETSON_ONE_ROOT')!;
 const load=(url:string)=>{const a=new T.TextureLoader().load(url);a.colorSpace=T.SRGBColorSpace;a.anisotropy=8;return a;};
 const a=load(crest),b=load(mascot);
 const art=detroitPanels(frame,a,b);
 return ()=>{art.dispose();a.dispose();b.dispose();};
}
