import * as T from 'three';

// The GLB's matte floor is a closed skin, including across both axle lines.
// Split only the affected floor triangles, interpolating both UV channels.
// Keep the borrowed coachwork intact for other actors and previews.
function tunnel(source:T.BufferGeometry){
  const position=source.getAttribute('position'),index=source.index!;
  const attributes=Object.entries(source.attributes);
  const arrays=attributes.map(([,a])=>Array.from(a.array));
  const coords=arrays[attributes.findIndex(([name])=>name==='position')];
  const indices:number[]=[],splits=new Map<string,number>();
  const planes=[-1.98,-1.86,-1.76,-1.46,-1.36,-1.3,-1.20,1.24,1.36,1.46,1.76,1.82,1.935];
  function cut(a:number,b:number,z:number){
    const key=Math.min(a,b)+':'+Math.max(a,b)+':'+z;
    const found=splits.get(key);
    if(found!==undefined)return found;
    const t=(z-coords[a*3+2])/(coords[b*3+2]-coords[a*3+2]);
    const next=coords.length/3;
    for(let i=0;i<attributes.length;i++){
      const data=arrays[i],size=attributes[i][1].itemSize;
      for(let k=0;k<size;k++)data.push(T.MathUtils.lerp(data[a*size+k],data[b*size+k],t));
    }
    coords[next*3+2]=z;splits.set(key,next);
    return next;
  }
  function emit(face:number[]){
    for(let j=2;j<face.length;j++)indices.push(face[0],face[j-1],face[j]);
  }
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    const depth=[position.getZ(a),position.getZ(b),position.getZ(c)];
    const near=Math.min(...depth),far=Math.max(...depth);
    if(Math.min(position.getY(a),position.getY(b),position.getY(c))>.575||
       Math.min(Math.abs(position.getX(a)),Math.abs(position.getX(b)),Math.abs(position.getX(c)))>.68||
       (near>-1.20&&far<1.24)||near>1.935||far< -1.98){
      indices.push(a,b,c);continue;
    }
    let face=[a,b,c];
    for(const z of planes){
      if(z<=near||z>=far)continue;
      const left:number[]=[],right:number[]=[];
      for(let k=0;k<face.length;k++){
        const from=face[k],to=face[(k+1)%face.length],x=coords[3*from+2],y=coords[3*to+2];
        if(x<=z)left.push(from);
        if(x>=z)right.push(from);
        if((x-z)*(y-z)<0){
          const at=cut(from,to,z);left.push(at);right.push(at);
        }
      }
      emit(left);face=right;
    }
    emit(face);
  }
  const moved=new Set<number>();
  for(let i=0;i<coords.length;i+=3){
    const x=Math.abs(coords[i]),y=coords[i+1],z=coords[i+2];
    if(x>(z<0 ? .668 : .518)||y>=.573)continue;
    const blend=z<0?Math.min((-z-1.20)/.10,(1.98+z)/.12,1):Math.min((z-1.24)/.12,(1.935-z)/.115,1);
    if(blend<=0)continue;
    // Clearance above the axle and wishbones lets the spring towers terminate
    // inside the wheel wells without moving the seat pan or outer fender.
    const station=Math.abs(z);
    const tower=T.MathUtils.clamp(Math.min((station-1.36)/.10,(1.82-station)/.06),0,1);
    coords[i+1]=T.MathUtils.lerp(y,.573-(.573-y)*.027,blend)+tower*(z<0?.19:.15);
    moved.add(i/3);
  }
  const result=new T.BufferGeometry();
  for(let i=0;i<attributes.length;i++){
    const [name,a]=attributes[i];
    result.setAttribute(name,new T.Float32BufferAttribute(arrays[i],a.itemSize));
  }
  result.setIndex(indices);
  result.computeVertexNormals();
  const normal=result.getAttribute('normal'),old=source.getAttribute('normal');
  for(let i=0;i<old.count;i++)if(!moved.has(i))normal.setXYZ(i,old.getX(i),old.getY(i),old.getZ(i));
  return result;
}

export function fitCadillacTunnels(body:T.Object3D){
  const trim=body.getObjectByName('Cadillac_Body')?.children.find((o):o is T.Mesh=>
    o instanceof T.Mesh&&!Array.isArray(o.material)&&o.material.name==='Cadillac_Trim');
  if(!trim)return;
  const original=trim.geometry,pan=tunnel(original);
  trim.geometry=pan;
  return ()=>{trim.geometry=original;pan.dispose();};
}

type Add=(part:T.BufferGeometry,prepare:(p:T.BufferAttribute,i:number)=>[number,number])=>void;
type Place=(index:number,start:T.Vector3,end:T.Vector3)=>void;
const gold=0xf8b743,edge=0xffdb79,steel=0xe8edf8,brass=0xa26324;
export const frontStations=[1.49,1.72];
export const armPivot=.397,armHeight=.302;
export const rearSeat=.527;

export function addSubframe(add:Add,endSpan:()=>void){
  // The axle's local Y axis runs between the two rear hub centres.
  // Keep all castings rigid; the mounting links articulate independently.
  const fixed=(part:T.BufferGeometry,color:number)=>{
    add(part.rotateZ(Math.PI/2),()=>[.5,color]);
  };
  fixed(new T.CylinderGeometry(.034,.034,1.407,10).rotateZ(Math.PI/2),gold);
  for(const side of [-1,1]){
    fixed(new T.CylinderGeometry(.043,.043,.045,10).rotateZ(Math.PI/2).translate(side*.682,0,0),edge);
    fixed(new T.CylinderGeometry(.042,.042,.05,10).rotateZ(Math.PI/2).translate(side*.455,0,0),brass);
    fixed(new T.CylinderGeometry(.032,.032,.046,8).rotateZ(Math.PI/2).translate(side*.705,0,0),steel);
    // Each stub starts inside the shaft and ends inside the rim's hub disc.
    // Weight its outer ring to the wheel so the axle can tilt on a grade.
    const stub=new T.CylinderGeometry(.025,.025,1,10);
    add(stub,(p,i)=>{
      const outer=p.getY(i)>0;
      p.setY(i,side*(outer?-.005:.720));
      return [outer?(side+1)*.5:.5,gold];
    });
  }
  fixed(new T.SphereGeometry(1,16,8).scale(.141,.099,.102).translate(0,-.029,0),gold);
  const profile=[[.08,0],[.105,.01],[.107,.018],[.104,.026],[.084,.027],[.078,.04],[.05,.06],[0,.068]];
  const cover=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),16);
  cover.rotateX(-Math.PI/2).translate(0,-.029,-.052).rotateZ(Math.PI/2);
  add(cover,(_,i)=>[.5,[brass,edge,edge,gold,brass,gold,edge,gold][i%profile.length]]);
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    fixed(new T.CylinderGeometry(.008,.008,.01,6).rotateX(Math.PI/2)
      .translate(.095*Math.cos(angle),-.029+.095*Math.sin(angle),-.081),steel);
  }
  endSpan();

  // Each side has a trailing arm and frame clevis. At the front, two
  // crossmembers support the inner pivots of the steering wishbones.
  function link(radius:number,color:number){
    add(new T.CylinderGeometry(radius,radius,1,8),(p,k)=>{
      const t=p.getY(k)+.5;p.setY(k,0);return [t,color];
    });
    endSpan();
  }
  for(let i=0;i<2;i++){link(.018,gold);link(.022,brass);}
  for(const _ of frontStations){
    link(.022,gold);
    for(let i=0;i<2;i++){link(.019,edge);link(.021,brass);}
  }
}

export class CadillacSubframe{
  private readonly points=Array.from({length:4},()=>new T.Vector3());
  private readonly start=new T.Vector3();
  private readonly end=new T.Vector3();
  private readonly pivot=new T.Vector3();
  private readonly socket=new T.Vector3();

  retain(i:number,point:T.Vector3){this.points[i].copy(point);}

  pose(first:number,body:T.Matrix4,place:Place){
    let k=first;
    const [leftArm,rightArm,rearLeft,rearRight]=this.points;
    place(k++,rearRight,rearLeft);
    for(let i=0;i<2;i++){
      const side=i===0?1:-1,x=side*.455;
      this.start.copy(rearRight).lerp(rearLeft,.5+x/rearRight.distanceTo(rearLeft));
      this.pivot.set(x,.314,-1.334).applyMatrix4(body);
      this.socket.set(x,.566,-1.334).applyMatrix4(body);
      place(k++,this.start,this.pivot);
      place(k++,this.pivot,this.socket);
    }
    for(const z of frontStations){
      this.start.set(-armPivot,armHeight,z).applyMatrix4(body);
      this.end.set(armPivot,armHeight,z).applyMatrix4(body);
      place(k++,this.start,this.end);
      for(let i=0;i<2;i++){
        const mount=i===0?this.end:this.start;
        this.socket.set(i===0 ? armPivot : -armPivot,.716,z).applyMatrix4(body);
        place(k++,mount,i===0?leftArm:rightArm);
        place(k++,mount,this.socket);
      }
    }
  }
}
