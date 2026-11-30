import * as T from 'three';

// The red chassis uses the same Fleetwood cabin proportions, shifted back
// 252 mm and raised 15 mm. Keep the silver driver's anchors in silver space.
const interior=(x:number,y:number,z:number)=>Math.abs(x)<=.915&&y<1.425&&z>=-1.535&&z<=1.176;
const interiorTrim=(x:number,y:number,z:number)=>Math.abs(x)<.857&&y>=.28&&y<1.125&&z>=-1.39&&z<=.93;

/** Partition only the index buffer. The cabin fit relies on the original
 * vertex numbers for the adjustable steering column. */
function filterTriangles(source:T.BufferGeometry,keep:(x:number,y:number,z:number)=>boolean,invert=false){
 const position=source.getAttribute('position'),index=source.getIndex()!;
 const selected:number[]=[];
 const inside=(v:number)=>keep(position.getX(v),position.getY(v),position.getZ(v));
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
  if((inside(a)&&inside(b)&&inside(c))!==invert)selected.push(a,b,c);
 }
 const result=new T.BufferGeometry();
 for(const [name,attribute] of Object.entries(source.attributes))result.setAttribute(name,attribute);
 result.setIndex(selected);
 result.boundingBox=source.boundingBox?.clone()??null;
 result.boundingSphere=source.boundingSphere?.clone()??null;
 return result;
}

export function fitHydraulicCadillacCabin(red:T.Object3D,silver:T.Object3D){
 const redBody=red.getObjectByName('ChassisGeometry')!;
 const assembly=new T.Group();assembly.name='MatchedCadillacCabin';
 assembly.position.set(0,.015,-.252);
 const body=new T.Group();body.name='SprungBody';
 assembly.add(body);
 for(const [name,inside] of [['Coachwork_3',interior],['Coachwork_2',interiorTrim]] as const){
  const source=silver.getObjectByName(name) as T.Mesh;
  const copy=source.clone(false);
  copy.geometry=filterTriangles(source.geometry,inside);
  body.add(copy);
 }
 body.add(silver.getObjectByName('SteeringWheel')!.clone(true));
 const remove:T.Object3D[]=[];
 redBody.traverse(object=>{
  if(!(object instanceof T.Mesh)||Array.isArray(object.material))return;
  const material=object.material.name;
  if(material==='Cadillac_Leather'||material==='Cadillac_Wood')remove.push(object);
  else if(['Cadillac_Chrome','Cadillac_Ivory','Cadillac_Trim'].includes(material)){
   object.geometry=filterTriangles(object.geometry,interiorTrim,true);
  }
 });
 remove.forEach(object=>object.removeFromParent());
 redBody.add(assembly);
}
