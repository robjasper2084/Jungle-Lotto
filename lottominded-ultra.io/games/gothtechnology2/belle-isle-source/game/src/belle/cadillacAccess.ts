import * as T from 'three';
import {ParkTerrain} from './terrain.ts';

/** Preserve the terrain authority and narrow only one synchronous panel sweep. */
export function panelObstacles(terrain:CarGround,x:number,z:number,radius:number){
  if(!(terrain instanceof ParkTerrain)||terrain.obstructed!==ParkTerrain.prototype.obstructed)return terrain.obstructed.bind(terrain);
  const minX=x-radius,maxX=x+radius,minZ=z-radius,maxZ=z+radius;
  const boxes=terrain.boxes.filter(b=>b.minX<=maxX&&b.maxX>=minX&&b.minZ<=maxZ&&b.maxZ>=minZ);
  // A moving panel tests solid obstacles even above water. Keep this query
  // separate from clear(), which also enforces the road travel boundary.
  const obstructed=(px:number,pz:number,margin:number)=>{
   const pad=margin+16*Number.EPSILON*Math.max(1,Math.abs(px),Math.abs(pz),Math.abs(margin));
   const local=terrain.obstructed===ParkTerrain.prototype.obstructed&&margin>=0&&Number.isFinite(pad)&&
    px-pad>=minX&&px+pad<=maxX&&pz-pad>=minZ&&pz+pad<=maxZ;
   return local?terrain.obstructed(px,pz,margin,boxes):terrain.obstructed(px,pz,margin);
  };
  return obstructed;
}

import type {CarGround} from './carController.ts';

/** Use a footprint-local view for one parked panel sweep. All actual point
 * and ray intersections still run on ParkTerrain's reviewed implementations.
 * Keep the live collision structures and omit unreachable candidates for this
 * footprint. The view lasts only for the synchronous sweep. */
export function panelSweepQueries(terrain:CarGround,x:number,z:number,radius:number){
  const full=terrain.footprintClearance?.(x,z,radius);
  const obstructed=full?.obstructed??panelObstacles(terrain,x,z,radius);
  const raycast=full?.raycast??terrain.raycastObstacle.bind(terrain);
  if(Object.getPrototypeOf(terrain)!==ParkTerrain.prototype||!(terrain instanceof ParkTerrain)||
     terrain.footprintClearance!==ParkTerrain.prototype.footprintClearance||
     terrain.obstructed!==ParkTerrain.prototype.obstructed||terrain.raycastObstacle!==ParkTerrain.prototype.raycastObstacle||
     !Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(radius)||radius<0)return {obstructed,raycast};
  const monuments=terrain.monuments.filter(m=>{
    const slack=16*Math.sqrt(Number.EPSILON)*Math.max(1,Math.abs(x),Math.abs(z),Math.abs(m.x),Math.abs(m.z),m.radius,radius);
    const reach=radius+m.radius+slack;
    return !(m.radius>=0)||!(Math.abs(m.x-x)>reach||Math.abs(m.z-z)>reach);
  });
  const view:ParkTerrain=Object.create(terrain,{monuments:{value:monuments}});
  // The unexpanded ray footprint is already within radius. Keep extra room
  // for the rotated rail slab's diagonal margin, including rounding at joins.
  const slack=16*Math.sqrt(Number.EPSILON)*Math.max(1,Math.abs(x),Math.abs(z),radius);
  const railReach=2*radius+1+slack;
  const rails=terrain.lagoonRails.filter(({bounds:b})=>!b||
    !(b.minX>x+railReach||b.maxX<x-railReach||b.minZ>z+railReach||b.maxZ<z-railReach));
  if(rails.length!==terrain.lagoonRails.length)Object.defineProperty(view,'lagoonRails',{value:rails});
  // Outside these envelopes both original building point tests reject. The
  // original ray tests also reject by origin distance for max <= 2 * radius.
  const map=terrain.map;
  const far=(center:number[])=>{
    const reach=52+3*radius+16*Math.sqrt(Number.EPSILON)*Math.max(1,Math.abs(x),Math.abs(z),Math.abs(center[0]),Math.abs(center[1]),radius);
    return Number.isFinite(reach)&&(Math.abs(center[0]-x)>reach||Math.abs(center[1]-z)>reach);
  };
  const nativeLand=terrain.land===ParkTerrain.prototype.land;
  const dossin=nativeLand&&map.dossin&&far(map.dossin.center)?undefined:map.dossin;
  const aquarium=nativeLand&&map.aquarium&&far(map.aquarium.center)?undefined:map.aquarium;
  const localBuildings=dossin!==map.dossin||aquarium!==map.aquarium;
  if(localBuildings)Object.defineProperty(view,'map',{value:{...map,dossin,aquarium}});
  if(!localBuildings&&view.lagoonRails===terrain.lagoonRails&&monuments.length===terrain.monuments.length)return {obstructed,raycast};
  const localBlocked=panelObstacles(view,x,z,radius),localRay=view.footprintClearance(x,z,radius).raycast;
  const within=(sx:number,sz:number,ex:number,ez:number,half:number)=>{
    const slack=16*Number.EPSILON*Math.max(1,Math.abs(sx),Math.abs(sz),Math.abs(ex),Math.abs(ez),Math.abs(half));
    const pad=half+slack;
    return half>=0&&Math.min(sx,ex)-pad>=x-radius&&Math.max(sx,ex)+pad<=x+radius&&
      Math.min(sz,ez)-pad>=z-radius&&Math.max(sz,ez)+pad<=z+radius;
  };
  return {
    obstructed:(px:number,pz:number,margin:number)=>
      terrain.obstructed===ParkTerrain.prototype.obstructed&&within(px,pz,px,pz,margin)
        ?localBlocked(px,pz,margin):obstructed(px,pz,margin),
    raycast:(o:Parameters<typeof raycast>[0],d:Parameters<typeof raycast>[1],max:number,half=.4)=>
      terrain.raycastObstacle===ParkTerrain.prototype.raycastObstacle&&Number.isFinite(max)&&max>=0&&(!localBuildings||(max<=2*radius&&terrain.land===ParkTerrain.prototype.land))&&
      within(o.x,o.z,o.x+d.x*max,o.z+d.z*max,half)?localRay(o,d,max,half):raycast(o,d,max,half)
  };
}


import selections from './cadillacAccessParts.json' with {type:'json'};

export type CadillacPanel='trunk'|'rearLeft'|'rearRight';
export type CadillacAccessReason='moving'|'blocked'|'exiting'|'unavailable';
export type CadillacAccessResult={accepted:boolean;opening:boolean;reason?:CadillacAccessReason};
export type CadillacPanelState={open:boolean;progress:number;angle:number};
export type CadillacAccessSnapshot={trunk:CadillacPanelState;rearLeft:CadillacPanelState;rearRight:CadillacPanelState;held:boolean;reason?:CadillacAccessReason};

/** Measured hinges in the shipped GLB's SprungBody coordinates. +X is the
 * driver's side, +Z is forward. The lid lifts about +X; rear doors swing out. */
export const CADILLAC_ACCESS_FIT={
  sourceSha256:selections.sourceSha256,
  trunk:{name:'Cadillac_TrunkLid',hinge:[0,1.0225,-1.5695],axis:'x',angle:1.25},
  rearLeft:{name:'Cadillac_RearLeftDoor',hinge:[.92,.6625,-.0336],axis:'y',angle:-1.03},
  rearRight:{name:'Cadillac_RearRightDoor',hinge:[-.92,.6625,-.0336],axis:'y',angle:1.03},
} as const;
const names:CadillacPanel[]=['trunk','rearLeft','rearRight'];
const bits={trunk:1,rearLeft:2,rearRight:4};
type Panel={group:T.Group;bounds:T.Box3;samples:T.Vector3[];radius:number;open:boolean;progress:number;triangles:number};
type Source={mesh:T.Mesh;geometry:T.BufferGeometry;labels:Uint8Array;mask:number;variants:Map<number,T.BufferGeometry>};

/** Preserve every source attribute and vertex ID (including the cabin's fitted
 * steering column). Only index buffers are partitioned. Closed cars retain the
 * original meshes and draw count; open-panel variants are cached on demand. */
export class CadillacAccess{
  readonly trunkLid:T.Group;
  private readonly panels:Record<CadillacPanel,Panel>;
  private readonly sources:Source[]=[];
  private readonly owned=new Set<T.BufferGeometry>();
  private mask=0;
  private lidFlex=0;
  private lidFinish?:T.Material;
  private reason:CadillacAccessReason|undefined;
  private disposed=false;
  private readonly body:T.Object3D;
  private readonly hydraulic?:{trunkLid:T.Group;setOpen(progress:number,flex?:number):void;dispose():void};
  constructor(body:T.Object3D,hydraulic?:CadillacAccess['hydraulic']){
    this.body=body;
    this.hydraulic=hydraulic;
    const create=(name:CadillacPanel):Panel=>{
      const fit=CADILLAC_ACCESS_FIT[name],group=new T.Group();group.name=fit.name;group.position.fromArray(fit.hinge);group.visible=false;body.add(group);
      return {group,bounds:new T.Box3(),samples:[],radius:0,open:false,progress:0,triangles:0};
    };
    this.panels={trunk:create('trunk'),rearLeft:create('rearLeft'),rearRight:create('rearRight')};
    if(hydraulic){
      const panel=this.panels.trunk;
      panel.group.removeFromParent();
      this.trunkLid=panel.group=hydraulic.trunkLid;
      this.trunkLid.traverse(o=>{if(o instanceof T.Mesh&&o.name.startsWith('Deck_'))panel.triangles+=o.geometry.index.count/3;});
      // Cover the full red deck, including the rolled lip and vertical rear
      // panel, in local hinge space. Terrain checks use the same swept grid.
      panel.bounds.set(new T.Vector3(-.75,-.43,-1.22),new T.Vector3(.75,.04,.03));
      this.samplePanel(panel);
      return;
    }
    this.trunkLid=this.panels.trunk.group;
    body.updateWorldMatrix(true,true);
    const inverseBody=body.matrixWorld.clone().invert(),point=new T.Vector3();
    for(const [meshName,selection] of Object.entries(selections.meshes)){
      const mesh=body.getObjectByName(meshName);
      if(!(mesh instanceof T.Mesh)||!mesh.geometry.index||mesh.geometry.attributes.position.count!==selection.positionCount||mesh.geometry.index.count!==selection.indexCount)
        throw new Error('Cadillac access geometry does not match the measured asset: '+meshName);
      const geometry=mesh.geometry,index=geometry.index!,labels=new Uint8Array(index.count);
      const source={mesh,geometry,labels,mask:0,variants:new Map<number,T.BufferGeometry>()};this.sources.push(source);
      const toBody=new T.Matrix4().multiplyMatrices(inverseBody,mesh.matrixWorld);
      for(const name of names){
        const ranges=(selection.parts as Partial<Record<CadillacPanel,number[][]>>)[name];if(!ranges)continue;
        const panel=this.panels[name],indices:number[]=[];
        for(const [start,count]of ranges)for(let i=start;i<start+count;i++){
          if(labels[i])throw new Error('Cadillac access selections overlap: '+meshName);
          labels[i]=bits[name];indices.push(index.getX(i));
        }
        source.mask|=bits[name];
        const split=this.indexGeometry(geometry,indices),child=new T.Mesh(split,mesh.material);
        // The exterior shell is single sided. Give the open deck lid a
        // painted underside behind the sign without changing shared paint.
        if(name==='trunk'&&meshName==='Coachwork_4'&&!Array.isArray(mesh.material)){
          const paint:T.Material=mesh.material.clone();
          paint.side=T.DoubleSide;child.material=this.lidFinish=paint;
        }
        child.name=panel.group.name+'_'+meshName;child.castShadow=mesh.castShadow;child.receiveShadow=mesh.receiveShadow;
        child.matrix.multiplyMatrices(new T.Matrix4().makeTranslation(-panel.group.position.x,-panel.group.position.y,-panel.group.position.z),toBody);
        child.matrix.decompose(child.position,child.quaternion,child.scale);
        panel.group.add(child);panel.triangles+=indices.length/3;
        for(const i of new Set(indices))panel.bounds.expandByPoint(point.fromBufferAttribute(geometry.attributes.position,i).applyMatrix4(toBody).sub(panel.group.position));
      }
    }
    for(const name of names){
      const panel=this.panels[name];if(!panel.triangles)throw new Error('Cadillac panel geometry missing: '+name);
      this.samplePanel(panel);
    }
  }
  private samplePanel(panel:Panel){
      // A coarse solid grid deliberately includes empty window/cavity space.
      // Each sphere covers its grid cell; short swept arcs cover between poses.
      const size=panel.bounds.getSize(new T.Vector3()),steps=size.toArray().map(length=>Math.max(1,Math.ceil(length/.24)));
      const spacing=size.toArray().map((length,i)=>length/steps[i]);panel.radius=Math.hypot(...spacing)/2+.006;
      for(let x=0;x<=steps[0];x++)for(let y=0;y<=steps[1];y++)for(let z=0;z<=steps[2];z++)
        panel.samples.push(new T.Vector3(panel.bounds.min.x+x*spacing[0],panel.bounds.min.y+y*spacing[1],panel.bounds.min.z+z*spacing[2]));
  }
  private angle(name:CadillacPanel){return this.hydraulic&&name==='trunk'?1.138:CADILLAC_ACCESS_FIT[name].angle;}
  private indexGeometry(source:T.BufferGeometry,indices:number[]|Uint16Array|Uint32Array){
    const geometry=new T.BufferGeometry();for(const [name,attribute]of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
    geometry.setIndex(Array.isArray(indices)?indices:new T.BufferAttribute(indices,1));geometry.name=source.name+' access indices';
    // computeBoundingBox() would include unused shared vertices from the whole
    // car. Bound only referenced vertices so culling follows the actual panel.
    const bounds=new T.Box3(),point=new T.Vector3(),position=source.attributes.position;
    const visited=new Uint8Array(position.count);
    for(const i of indices){
      if(visited[i])continue;
      visited[i]=1;bounds.expandByPoint(point.fromBufferAttribute(position,i));
    }
    geometry.boundingBox=bounds;geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere());this.owned.add(geometry);return geometry;
  }
  private bodyVariant(source:Source,relevant:number){
    let geometry=source.variants.get(relevant);
    if(!geometry){
      const index=source.geometry.index!,selected=new Uint32Array(index.count);
      let count=0,maxIndex=0;
      for(let i=0;i<index.count;i++)if(!(source.labels[i]&relevant)){
        const vertex=index.getX(i);
        selected[count++]=vertex;
        maxIndex=Math.max(maxIndex,vertex);
      }
      const indices=maxIndex>=65535?selected.slice(0,count):new Uint16Array(selected.subarray(0,count));
      geometry=this.indexGeometry(source.geometry,indices);source.variants.set(relevant,geometry);
    }
    return geometry;
  }
  /** Prepare the ambient car during covered startup, leaving every panel in its live state. */
  prepareTrunkGeometry(){
    if(this.disposed)return;
    for(const source of this.sources)if(source.mask&bits.trunk)this.bodyVariant(source,bits.trunk);
  }
  /** Exercise the real sweep during covered startup. The actual toggle
   * still checks current terrain and never consumes a warmup result. */
  warmTrunkClearance(terrain:CarGround,referenceY:number){
    if(this.disposed)return;
    this.clear('trunk',1,terrain,referenceY);
  }
  private setMask(mask:number){
    if(this.hydraulic){this.hydraulic.setOpen(this.trunkProgress,this.lidFlex);this.mask=mask&1;return;}
    if(mask===this.mask)return;this.mask=mask;
    for(const source of this.sources){
      const relevant=mask&source.mask;
      if(!relevant){source.mesh.geometry=source.geometry;continue;}
      source.mesh.geometry=this.bodyVariant(source,relevant);
    }
    for(const name of names)this.panels[name].group.visible=!!(mask&bits[name]);
  }
  /** Check a conservative swept volume against the same terrain and obstacle
   * queries as the car. This is a parked clearance guard, not a rigid-body door
   * solver. No mesh scans or collision queries are done during steady driving. */
  private clear(name:CadillacPanel,target:number,terrain:CarGround,referenceY:number){
    return this.sweep(name,target,terrain,referenceY,false).next().value===true;
  }
  private *sweep(name:CadillacPanel,target:number,terrain:CarGround,referenceY:number,incremental:boolean):Generator<void,boolean>{
    const panel=this.panels[name],fit=CADILLAC_ACCESS_FIT[name];this.body.updateWorldMatrix(true,false);
    const from=panel.progress*this.angle(name),to=target*this.angle(name),steps=Math.max(1,Math.ceil(Math.abs(to-from)/.085));
    const rotation=new T.Matrix4(),transform=new T.Matrix4(),previous=panel.samples.map(()=>new T.Vector3()),point=new T.Vector3(),direction=new T.Vector3();
    const radius=panel.radius+.003;
    // Refresh local obstacle candidates after each yield. Adjacent samples
    // are connected by the same swept rays, including across slice boundaries.
    let queries:ReturnType<typeof panelSweepQueries>|undefined;
    for(let step=0;step<=steps;step++){
      if(incremental&&step>0&&step%2===0){
        queries=undefined;
        yield;
        this.body.updateWorldMatrix(true,false);
      }
      const center=this.body.matrixWorld.elements;
      const {obstructed:blocked,raycast:cast}=queries??=panelSweepQueries(terrain,center[12],center[14],6);
      const angle=T.MathUtils.lerp(from,to,step/steps);
      if(fit.axis==='x')rotation.makeRotationX(angle);else rotation.makeRotationY(angle);
      transform.makeTranslation(panel.group.position).multiply(rotation).premultiply(this.body.matrixWorld);
      for(let i=0;i<panel.samples.length;i++){
        point.copy(panel.samples[i]).applyMatrix4(transform);
        if(blocked(point.x,point.z,radius)||point.y<terrain.height(point.x,point.z,referenceY)+radius)return false;
        if(step){
          direction.copy(point).sub(previous[i]);const distance=direction.length();
          if(distance>1e-7){direction.multiplyScalar(1/distance);const hit=cast(previous[i],direction,distance,radius);if(hit!==null&&hit<=distance)return false;}
        }
        previous[i].copy(point);
      }
    }
    return true;
  }
  // Only the autonomous parked car can wait for clearance. Leave the
  // lid latched in its current state until every sample and ray passes.
  private trafficSweep?:{open:boolean;x:number;z:number;y:number;heading:number;scan:Generator<void,boolean>};
  trafficTrunk(open:boolean|null,terrain:CarGround,pose:{x:number;y:number;z:number;heading:number;speed:number}){
    const panel=this.panels.trunk;
    if(this.disposed||this.hydraulic||open===null||pose.speed!==0||panel.open===open||panel.progress!==Number(panel.open)){
      this.trafficSweep=undefined;return false;
    }
    const {x,z,y,heading}=pose,job=this.trafficSweep;
    if(!job||job.open!==open||job.x!==x||job.z!==z||job.y!==y||job.heading!==heading){
      this.trafficSweep={open,x,z,y,heading,scan:this.sweep('trunk',Number(open),terrain,y,true)};
    }
    const result=this.trafficSweep!.scan.next();
    if(!result.done)return false;
    this.trafficSweep=undefined;
    if(!result.value){this.reject('blocked',open);return false;}
    panel.open=open;this.reason=undefined;this.refreshMask();return true;
  }
  toggle(name:CadillacPanel,terrain:CarGround,referenceY:number):CadillacAccessResult{
    if(this.hydraulic&&name!=='trunk')return this.reject('unavailable');
    const panel=this.panels[name],opening=!panel.open;
    if(this.disposed)return this.reject('unavailable',opening);
    if(!this.clear(name,Number(opening),terrain,referenceY))return this.reject('blocked',opening);
    panel.open=opening;this.reason=undefined;this.refreshMask();return{accepted:true,opening};
  }
  reject(reason:CadillacAccessReason,opening=false):CadillacAccessResult{this.reason=reason;return{accepted:false,opening,reason};}
  /** Exit closes rear panels before placing the player beside the car. */
  closeAll(terrain:CarGround,referenceY:number){
    for(const name of names)if(this.panels[name].progress>0||this.panels[name].open)
      if(!this.clear(name,0,terrain,referenceY)){this.reason='blocked';return false;}
    for(const name of names)this.panels[name].open=false;this.reason=undefined;this.refreshMask();return true;
  }
  private refreshMask(){this.setMask(names.reduce((mask,name)=>mask|(this.panels[name].open||this.panels[name].progress>0?bits[name]:0),this.lidFlex?bits.trunk:0));}
  // Borrow the split lid while the latch vibrates. Leave access, parking
  // interlocks, clearance tests and the networked opening angle unchanged.
  setLidFlex(angle:number){
    if(this.disposed)return;
    const changed=!!angle!==!!this.lidFlex;
    this.lidFlex=angle;
    this.trunkLid.rotation.x=this.trunkProgress*this.angle('trunk')+angle;
    if(changed)this.refreshMask();
  }
  update(dt:number,reduced:boolean){
    const blend=reduced?1:1-Math.exp(-T.MathUtils.clamp(Number.isFinite(dt)?dt:0,0,.12)*8);
    for(const name of names){const panel=this.panels[name],target=Number(panel.open);panel.progress=T.MathUtils.lerp(panel.progress,target,blend);
      if(Math.abs(panel.progress-target)<.0001)panel.progress=target;
      panel.group.rotation[CADILLAC_ACCESS_FIT[name].axis]=panel.progress*this.angle(name)||0;
    }
    this.refreshMask();
  }
  /** A receiving client displays the driver's validated panel positions. */
  present(progress:readonly [number,number,number]){
    names.forEach((name,i)=>{
      const panel=this.panels[name];
      panel.progress=this.hydraulic&&i?0:progress[i];panel.open=panel.progress===1;
      panel.group.rotation[CADILLAC_ACCESS_FIT[name].axis]=panel.progress*this.angle(name)||0;
    });
    this.refreshMask();
  }
  reset(){this.trafficSweep=undefined;this.lidFlex=0;for(const name of names){const panel=this.panels[name];panel.open=false;panel.progress=0;panel.group.rotation.set(0,0,0);}this.reason=undefined;this.setMask(0);}
  get trunkProgress(){return this.panels.trunk.progress;}
  get held(){return names.some(name=>this.panels[name].open||this.panels[name].progress>0);}
  snapshot():CadillacAccessSnapshot{
    const state=(name:CadillacPanel)=>({open:this.panels[name].open,progress:this.panels[name].progress,angle:this.panels[name].progress*this.angle(name)||0});
    return{trunk:state('trunk'),rearLeft:state('rearLeft'),rearRight:state('rearRight'),held:this.held,...(this.reason?{reason:this.reason}:{})};
  }
  diagnostics(){return{...this.snapshot(),sourceSha256:this.hydraulic?'ebc82ba962113502819af92761545b6bc88f3622814c4c04133ac0761eaa345d':selections.sourceSha256,selection:'original triangle indices; source attributes retained',
    collision:'parked conservative swept-panel clearance',panels:Object.fromEntries(names.filter(name=>!this.hydraulic||name==='trunk').map(name=>{const p=this.panels[name];return[name,{triangles:p.triangles,hinge:p.group.position.toArray(),axis:CADILLAC_ACCESS_FIT[name].axis,bounds:{min:p.bounds.min.toArray(),max:p.bounds.max.toArray()},clearanceSamples:p.samples.length,clearanceRadius:p.radius}];})),
    activeMask:this.mask,cachedIndexGeometries:this.owned.size};}
  dispose(){if(this.disposed)return;this.reset();this.hydraulic?.dispose();this.lidFinish?.dispose();for(const panel of Object.values(this.panels))panel.group.removeFromParent();for(const geometry of this.owned)geometry.dispose();this.owned.clear();this.disposed=true;}
}
