import {BufferAttribute,BufferGeometry,Mesh,Vector3,type Object3D} from 'three';

// One Detroit Center, in the skyline GLB's east/south metre coordinates.
// The outline, orientation and peak come from the existing 18-point footprint.
// Gable proportions are visual estimates from the Detroit Historical Society
// and the Skyscraper Center's views of the granite tower.
const east=-3553,south=1863,angle=.525,c=Math.cos(angle),s=Math.sin(angle);
const eaves=148.5,ridge=182.1,peak=186.9,half=19.3,face=23.95;
type Point=[number,number,number];

function buildCrown(){
 const positions:number[]=[],normals:number[]=[],indices:number[]=[];
 const ab=new Vector3(),ac=new Vector3();
 for(let side=0;side<4;side++){
  const turn=angle+side*Math.PI/2,cos=Math.cos(turn),sin=Math.sin(turn);
  const world=([x,y,z]:Point)=>new Vector3(east+x*cos+z*sin,y,south-x*sin+z*cos);
  function facet(...points:Point[]){
   const vertices=points.map(world),i=positions.length/3;
   const [a,b,d]=vertices;
   const normal=ab.subVectors(b,a).cross(ac.subVectors(d,a)).normalize();
   for(const v of vertices){
    positions.push(v.x,v.y,v.z);
    normals.push(normal.x,normal.y,normal.z);
   }
   indices.push(i,i+1,i+2);
   if(points.length===4)indices.push(i,i+2,i+3);
  }
  // The two ridges cross at the middle. Adjacent pitches share a valley.
  facet([-half,eaves,face],[half,eaves,face],[0,ridge,face]);
  facet([half,eaves,face],[half,eaves,half],[0,ridge,0],[0,ridge,face]);
  facet([-half,eaves,half],[-half,eaves,face],[0,ridge,face],[0,ridge,0]);
  for(let pier=-4;pier<=4;pier++){
   const x=pier*4.65,top=peak-2.2-Math.abs(x)*(ridge-eaves)/half;
   const width=pier===0?1.06:.76;
   const corners:Point[]=[[x-width,top,24.45],[x+width,top,24.45],[x+width,top,22.85],[x-width,top,22.85]];
   for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4];
    facet([a[0],eaves,a[2]],[b[0],eaves,b[2]],b,a);
    facet(a,b,[x,top+2.2,23.65]);
   }
  }
 }
 return {positions,normals,indices};
}

/** Before the first render, refine only the identified static display mesh.
 * The GLB, shared source buffers, material, collision and shadow flags stay
 * intact. The usual near and far batches both consume the same detail. */
export function addDetroitCenterCrown(root:Object3D){
 if(!root.name.startsWith('Detroit skyline'))return false;
 const mesh=root.children.find((o):o is Mesh=>o instanceof Mesh&&o.material.name==='Detroit limestone');
 if(!mesh||!mesh.position.equals(new Vector3())||mesh.quaternion.w!==1||!mesh.scale.equals(new Vector3(1,1,1)))return false;
 const source=mesh.geometry,position=source.getAttribute('position'),normal=source.getAttribute('normal'),index=source.index;
 if(!index||source.groups.length||Object.keys(source.attributes).length!==2||
    !(position instanceof BufferAttribute)||!(normal instanceof BufferAttribute)||
    !(position.array instanceof Float32Array)||!(normal.array instanceof Float32Array)||
    position.itemSize!==3||normal.itemSize!==3||position.count!==normal.count||source.drawRange.count!==Infinity)return false;
 const cap:number[]=[];
 let base=0,roof=0;
 for(let i=0;i<position.count;i++){
  const x=position.getX(i)-east,z=position.getZ(i)-south;
  if(Math.max(Math.abs(c*x-s*z),Math.abs(s*x+c*z))>=26)continue;
  const y=position.getY(i);
  if(Math.abs(y-peak)<.01){cap.push(i);if(normal.getY(i)>.99)roof++;}
  else if(Math.abs(y-2)<.01)base++;
  else return false;
 }
 // A newer model may have its own crown. Never stack or guess at a match.
 if(base!==36||cap.length!==54||roof!==18)return false;
 const crown=buildCrown();
 const vertices=new Float32Array(position.array.length+crown.positions.length);
 vertices.set(position.array);
 for(const i of cap)vertices[i*3+1]=eaves;
 vertices.set(crown.positions,position.array.length);
 const normals=new Float32Array(normal.array.length+crown.normals.length);
 normals.set(normal.array);normals.set(crown.normals,normal.array.length);
 const elements=vertices.length/3>65535?new Uint32Array(index.count+crown.indices.length):new Uint16Array(index.count+crown.indices.length);
 elements.set(index.array);
 for(let i=0;i<crown.indices.length;i++)elements[index.count+i]=position.count+crown.indices[i];
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new BufferAttribute(vertices,3));
 geometry.setAttribute('normal',new BufferAttribute(normals,3));
 geometry.setIndex(new BufferAttribute(elements,1));
 mesh.geometry=geometry;
 return true;
}
