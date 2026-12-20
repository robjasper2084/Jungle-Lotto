import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// The Fleetwood deck is a disconnected island in the original paint primitive.
// Requiring the *whole island* to fit keeps the quarter panels, bumper and
// windscreen surround stationary even where they share the lid's envelope.
function splitDeck(source:T.BufferGeometry,paint:boolean){
  const p=source.attributes.position,index=source.index!;
  const outside=p.count,sets=new Uint32Array(outside+1);
  sets[outside]=outside;
  for(let i=0;i<p.count;i++){
    const rear=p.getZ(i)<(paint?-1.815:-2.90)&&p.getY(i)>.577&&Math.abs(p.getX(i))<(paint ? .75 : .715);
    sets[i]=rear?i:outside;
  }
  const root=(i:number)=>{
    while(sets[i]!==i){sets[i]=sets[sets[i]];i=sets[i];}
    return i;
  };
  // The largest representative is the sentinel for a fixed component.
  for(let i=0;i<index.count;i+=3){
    const a=root(index.getX(i)),b=root(index.getX(i+1)),c=root(index.getX(i+2));
    sets[a]=sets[b]=sets[c]=Math.max(a,b,c);
  }
  const fixed:number[]=[],moving:number[]=[];
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i);
    (root(a)===outside?fixed:moving).push(a,index.getX(i+1),index.getX(i+2));
  }
  return {fixed,moving};
}

function indexedPart(source:T.BufferGeometry,indices:number[]){
  const part=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(source.attributes))part.setAttribute(name,attr);
  part.setIndex(indices);
  // The position buffer still includes the opposite end of the car.
  const bounds=new T.Box3(),point=new T.Vector3(),p=source.attributes.position;
  for(const i of indices)bounds.expandByPoint(point.fromBufferAttribute(p,i));
  part.boundingBox=bounds;
  part.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
  return part;
}

type Point=[number,number,number];
const box=(size:Point,at:Point,radius=0,tilt=0)=>
  (radius?new RoundedBoxGeometry(...size,1,radius):new T.BoxGeometry(...size)).rotateX(tilt).translate(...at);
function tube(path:Point[],radius:number){
  const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)));
  return new T.TubeGeometry(curve,12,radius,8,false);
}

// Bake the original Blender bay and underlid fittings into one draw per finish.
// All dimensions below are metres in ChassisGeometry or hinge-local space.
function fittings(bay:T.Group,lid:T.Group){
  const carpet=new T.MeshStandardMaterial({name:'Fleetwood carpet',roughness:.94,vertexColors:true});
  const metal=new T.MeshStandardMaterial({name:'Fleetwood hardware',roughness:.32,metalness:.65,vertexColors:true});
  const lamp=new T.MeshStandardMaterial({name:'Fleetwood deck lamps',emissive:0xffdcac,emissiveIntensity:.8,vertexColors:true});
  const batches=new Map<T.Material,T.BufferGeometry[]>(),owned:T.BufferGeometry[]=[];
  function add(finish:T.Material,color:number,part:T.BufferGeometry){
    if(part.index){const flat=part.toNonIndexed();part.dispose();part=flat;}
    const tint=new T.Color(color),colors=new Float32Array(part.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i);
    part.setAttribute('color',new T.BufferAttribute(colors,3));part.deleteAttribute('uv');
    const list=batches.get(finish)??[];list.push(part);batches.set(finish,list);
  }
  function finish(group:T.Group){
    for(const [material,parts] of batches){
      const geometry=mergeGeometries(parts)!;
      for(const part of parts)part.dispose();
      const mesh=new T.Mesh(geometry,material);
      mesh.name=group.name+' '+material.name;
      mesh.castShadow=mesh.receiveShadow=material!==lamp;
      group.add(mesh);owned.push(geometry);
    }
    batches.clear();
  }
  const felt=0x38383c,vinyl=0x211f22,black=0x101114,chrome=0xd8dce0,paint=0x792031;
  add(carpet,felt,box([1.457,.052,1.012],[0,.464,-2.465],.004));
  add(carpet,felt,box([1.446,.506,.065],[0,.722,-1.963],.021));
  add(carpet,black,box([1.44,.037,.183],[0,.955,-1.892],.014));
  add(carpet,felt,box([1.447,.171,.073],[0,.503,-2.947],.015));
  add(metal,paint,box([1.439,.077,.053],[0,.553,-2.986],.013));
  add(metal,chrome,box([1.403,.008,.072],[0,.587,-2.946],.003));
  add(carpet,black,box([1.37,.004,.024],[0,.592,-2.944]));
  add(metal,vinyl,box([.096,.009,.054],[0,.597,-2.945]));
  add(metal,chrome,tube([[-.022,.598,-2.948],[-.02,.617,-2.948],[.02,.617,-2.948],[.022,.598,-2.948]],.004));
  const wall=[[1.836,.975],[2.003,.958],[2.852,.848],[2.936,.802],[2.98,.589],
    [2.98,.463],[1.955,.463],[1.955,.78],[1.836,.78]];
  const profile=new T.Shape(wall.map(([depth,height])=>new T.Vector2(depth,height)));
  for(const s of [-1,1]){
    const lining=new T.ExtrudeGeometry(profile,{depth:.039,bevelEnabled:false});
    add(carpet,felt,lining.rotateY(Math.PI/2).translate(s===1 ? .698 : -.737,0,0));
    add(carpet,black,tube(wall.slice(0,5).map(([d,h])=>[s*.714,h,-d]),.008));
    add(metal,chrome,tube(wall.slice(0,5).map(([d,h])=>[s*.701,h-.012,-d]),.0035));
    add(metal,chrome,new T.CylinderGeometry(.013,.013,.078,12).rotateZ(Math.PI/2).translate(s*.622,.987,-1.84));
    add(metal,vinyl,box([.056,.052,.110],[s*.622,.966,-1.871],.008));
    add(metal,0xd39f47,new T.CylinderGeometry(.004,.004,.005,8).translate(s*.049,.595,-2.946));
  }
  finish(bay);

  // Leave 5 mm above the pressure gauges when the deck is down.
  const pad=(part:T.BufferGeometry)=>part.rotateX(-.117).translate(0,-.048,-.035);
  add(metal,paint,pad(box([1.376,.031,1.058],[0,.002,-.505],.015)));
  add(carpet,vinyl,pad(box([1.27,.022,.87],[0,-.017,-.502],.010)));
  add(carpet,felt,pad(box([1.202,.012,.807],[0,-.030,-.503],.006)));
  for(const s of [-1,1]){
    const x=s*.622;
    for(const d of [.1,.3,.5,.7,.9]){
      add(carpet,black,pad(new T.CylinderGeometry(.008,.008,.005,8).translate(x,-.029,-d)));
    }
    add(metal,vinyl,tube([[x,-.026,.013],[x,-.071,-.08],[x,-.095,-.161],[x,-.09,-.244]],.014));
    add(metal,vinyl,pad(box([.194,.015,.045],[s*.411,-.043,-.779],.007)));
    add(lamp,0xfff3df,pad(box([.171,.005,.023],[s*.411,-.052,-.779],.002)));
  }
  // Tuck the fold under the shipped GLB's lower, rounded rear corners.
  add(metal,paint,box([1.389,.241,.033],[0,-.286,-1.089],.010,.32));
  add(metal,vinyl,box([.084,.044,.041],[0,-.384,-1.146],.010));
  finish(lid);
  return ()=>{for(const g of owned)g.dispose();carpet.dispose();metal.dispose();lamp.dispose();};
}

/** The sprung bay takes the pump installation in unmodified chassis coordinates.
 * The hinge stays visible even when closed so an external plate can follow it. */
export class HydraulicTrunk{
  readonly trunkLid=new T.Group();
  readonly bay=new T.Group();
  private readonly deck=new T.Group();
  private readonly sources:{mesh:T.Mesh;original:T.BufferGeometry;fixed:T.BufferGeometry;moving:T.BufferGeometry}[]=[];
  private readonly disposeFittings:()=>void;
  private disposed=false;

  constructor(body:T.Object3D){
    const shell=body.getObjectByName('Cadillac_Body');
    if(!shell)throw new Error('Missing red Fleetwood body');
    this.trunkLid.name='Hydraulic_TrunkLid';this.trunkLid.position.set(0,1.014,-1.839);
    this.bay.name='Hydraulic_TrunkBay';this.deck.name='Hydraulic_Deck';
    this.deck.visible=this.bay.visible=false;
    for(const mesh of shell.children){
      if(!(mesh instanceof T.Mesh)||!mesh.geometry.index||Array.isArray(mesh.material))continue;
      const original:T.BufferGeometry=mesh.geometry;
      const {fixed,moving}=splitDeck(original,mesh.material.name==='Cadillac_WinePaint');
      if(!moving.length)continue;
      const panel=indexedPart(original,moving),child=new T.Mesh(panel,mesh.material);
      child.name='Deck_'+mesh.name;
      child.castShadow=mesh.castShadow;child.receiveShadow=mesh.receiveShadow;
      child.position.copy(this.trunkLid.position).negate();
      this.deck.add(child);
      this.sources.push({mesh,original,fixed:indexedPart(original,fixed),moving:panel});
    }
    this.disposeFittings=fittings(this.bay,this.deck);
    this.trunkLid.add(this.deck);body.add(this.trunkLid,this.bay);
  }

  setOpen(progress:number,flex=0){
    if(this.disposed)return;
    const angle=1.138*T.MathUtils.clamp(progress,0,1),open=angle>0;
    this.trunkLid.rotation.x=angle+flex;
    this.bay.visible=open;
    const split=open||!!flex;
    if(split===this.deck.visible)return;
    this.deck.visible=split;
    for(const {mesh,original,fixed} of this.sources)mesh.geometry=split?fixed:original;
  }

  dispose(){
    if(this.disposed)return;
    this.setOpen(0);
    this.disposed=true;
    this.bay.removeFromParent();this.trunkLid.removeFromParent();
    for(const {moving,fixed} of this.sources){moving.dispose();fixed.dispose();}
    this.disposeFittings();
  }
}
