import * as T from 'three';

// Both pilot rigs use separate skinned glove pieces bound to one
// hand bone. Keep their materials, skeletons and draw slots. Shape each
// piece in millimetres about the physical grip, then map it to bind space.
const cuts=new WeakMap<T.BufferGeometry,T.BufferGeometry>();
type Ring=[number,number,number,number,number?];
function shape(part:string,jet:boolean,matrix:T.Matrix4,bone:number,byteJoints:boolean){
 const positions:number[]=[],indices:number[]=[],joints:number[]=[],weights:number[]=[];
 const p=new T.Vector3(),n=12;
 // Local X points along the grip toward the thumb, Y toward the knuckles,
 // Z ahead of the vehicle. Cross sections follow the curve in Y/Z.
 function tube(rows:Ring[]){
  const base=positions.length/3;
  for(let i=0;i<rows.length;i++){
   const [u,v,w,a,b=a]=rows[i];
   const prev=rows[Math.max(0,i-1)],next=rows[Math.min(i+1,rows.length-1)];
   const tilt=Math.atan2(next[1]-prev[1],next[2]-prev[2]);
   for(let j=0;j<n;j++){
    const t=j*2*Math.PI/n,d=b*Math.sin(t);
    p.set(u+a*Math.cos(t),v+d*Math.cos(tilt),w-d*Math.sin(tilt)).multiplyScalar(.001).applyMatrix4(matrix);
    positions.push(p.x,p.y,p.z);joints.push(bone,0,0,0);weights.push(1,0,0,0);
    if(i){
     const x=base+i*n+j,y=base+i*n+(j+1)%n;
     indices.push(x-n,y-n,y,x-n,y,x);
    }
   }
  }
  const end=base+n*(rows.length-1);
  for(let j=1;j<n-1;j++)indices.push(base,base+j+1,base+j,end,end+j,end+j+1);
 }
 const size=jet?.77:1,rx=jet?23:24,rz=jet?27:24;
 const span=jet?16.7:22;
 if(part==='Palm'){
  tube([[0,8,-60*size,25*size,23*size],[0,10,-49*size,35*size,27*size],
   [0,15,-38*size,42*size,25*size],[0,24,-28*size,46*size,20*size],
   [0,31,-16*size,47*size,14*size],[0,34,-5*size,44*size,10*size],[0,34,2,37*size,7*size]]);
 }else if(part==='Cuff'){
  tube([[0,9,-87*size,35*size,33*size],[0,9,-82*size,41*size,37*size],
   [0,9,-79*size,42*size,39*size],[0,9,-76*size,41*size,38*size],
   [0,9,-64*size,40*size,37*size],[0,9,-61*size,41*size,37*size],
   [0,9,-58*size,38*size,34*size],[0,9,-47*size,32*size,28*size]]);
 }else if(part==='Knuckle_Pad'){
  for(let i=0;i<4;i++){
   const u=(i-1.5)*span;
   tube([[u,38,-23*size,5*size,3*size],[u,41,-16*size,9*size,5*size],
    [u,41,-4*size,10*size,6*size],[u,39,3,8*size,5*size],[u,37,7,5*size,3*size]]);
  }
  tube([[0,43*size,-78*size,12*size,3*size],[0,46*size,-75*size,15*size,4*size],
   [0,46*size,-66*size,15*size,4*size],[0,43*size,-63*size,12*size,3*size]]);
 }else if(part==='Thumb'){
  tube([[14*size,5,-47*size,14*size],[24*size,-5,-41*size,15*size],
   [31*size,-19,-31*size,14*size],[33*size,-30,-22*size,13*size],
   [30*size,-35,-9*size,12*size],[22*size,-35,2,11*size],[16*size,-33,9,6*size]]);
 }else{
  const i=Number(part.at(-1)),u=(i-1.5)*span,r=(i===0?9.65:10.55)*size;
  const rows:Ring[]=[];
  for(let j=0;j<=16;j++){
   const t=-.31+[2.59,2.87,2.96,2.8][i]*j/16;
   const radius=r*(j===16?.45:j===15?.84:j===6||j===12?.91:1);
   rows.push([u,Math.cos(t)*(rx+r),Math.sin(t)*(rz+r),radius]);
  }
  tube(rows);
 }
 if(matrix.determinant()<0)indices.reverse();
 const g=new T.BufferGeometry();
 g.setIndex(indices);
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 // The patrol batches gloves with the original panels by material. Keep
 // the source joint width unless the new hand index needs more bits.
 const JointAttribute=byteJoints&&bone<=255?T.Uint8BufferAttribute:T.Uint16BufferAttribute;
 g.setAttribute('skinIndex',new JointAttribute(joints,4));
 g.computeVertexNormals();
 return g;
}

export function pilotGrip(rider:T.Object3D,hand:T.Object3D,control:T.Object3D,side:string,jet:boolean){
 const sign=side==='L'?-1:1;
 const wrist=jet?new T.Vector3(0,.009,-.050):new T.Vector3(-.014,0,.064);
 // CORLEO's local X points down and its Y runs along the handle.
 const frame=control.getWorldQuaternion(new T.Quaternion());
 const axial=jet?new T.Vector3(0,1,0):new T.Vector3(0,sign,0);
 const outer=jet?new T.Vector3(sign,0,0):new T.Vector3(-1,0,0);
 const forward=new T.Vector3(0,0,jet?1:-1);
 const contact=hand.getWorldPosition(new T.Vector3()).sub(wrist.clone().applyQuaternion(frame));
 const relative=new T.Matrix4().makeBasis(axial.applyQuaternion(frame),outer.applyQuaternion(frame),forward.applyQuaternion(frame))
  .setPosition(contact).premultiply(hand.matrixWorld.clone().invert());
 rider.traverse(o=>{
  if(!(o instanceof T.SkinnedMesh))return;
  const match=/Glove_(Palm|Thumb|Knuckle_Pad|Cuff|Finger)_([LR])(?:_([0-3]))?$/.exec(o.name);
  if(!match||match[2]!==side)return;
  const index=o.skeleton.bones.indexOf(hand as T.Bone);
  if(index<0)return;
  let g=cuts.get(o.geometry);
  if(!g){
   const bind=o.bindMatrix.clone().invert().multiply(o.skeleton.boneInverses[index].clone().invert()).multiply(relative);
   g=shape(match[3]??match[1],jet,bind,index,o.geometry.attributes.skinIndex.array instanceof Uint8Array);
   cuts.set(o.geometry,g);
  }
  o.geometry=g;
  o.frustumCulled=false;
 });
 return wrist;
}
