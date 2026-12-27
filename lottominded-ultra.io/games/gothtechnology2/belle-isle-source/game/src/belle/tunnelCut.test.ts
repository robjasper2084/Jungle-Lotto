import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {clearTunnelStreetDetails,cutTunnelGeometry,TUNNEL_CUT_HALF} from './tunnelCut.ts';
import {TUNNEL_END,TUNNEL_PORTAL,tunnelWorld} from './jeffersonTunnel.ts';
import {createJeffersonSidewalkSurface,type JeffersonSidewalkData} from './jeffersonSidewalks.ts';
import {createPavementGeometry,type PavementPart} from './pavement.ts';
import {RoadContactSurface} from './roadContactSurface.ts';
import {maskDistrictGround} from './detroitWaterMask.ts';
import type {StreetPlan} from './streetPlan.ts';

const read=(path:string)=>readFileSync(new URL(path,import.meta.url));
const v=(s:number,q:number)=>{const [x,z]=tunnelWorld(s,q);return {x,z};};
const down=new T.Vector3(0,-1,0);
function hit(mesh:T.Object3D,s:number,q:number){
 const {x,z}=v(s,q);
 return new T.Raycaster(new T.Vector3(x,12,z),down).intersectObject(mesh,true).length>0;
}

test('large through-triangles lose only the two open ramps and retain interpolated UVs, deck and road contact',()=>{
 const g=new T.BufferGeometry(),p:number[]=[],uv:number[]=[];
 for(const [s,q] of [[-310,-30],[310,-30],[310,30],[-310,30]]){
  const {x,z}=v(s,q);p.push(x,2,z);uv.push(x/8,z/8);
 }
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex([0,1,2,2,3,0]);
 cutTunnelGeometry(g);
 const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})),road=new RoadContactSurface();
 road.add(g);
 for(const sign of [-1,1])for(const s of [0,23.49,23.51,39.99,40.01,70,122.99,123.01,180]){
  for(const q of [-8,-6.37,-6.35,-4,0,4,6.35,6.37,8]){
   const keep=s<=TUNNEL_PORTAL||s>=TUNNEL_END||Math.abs(q)>TUNNEL_CUT_HALF;
   assert.equal(hit(mesh,sign*s,q),keep,'ray '+sign*s+','+q);
   assert.equal(road.height(...tunnelWorld(sign*s,q),1.9)>1.95,keep,'support '+sign*s+','+q);
  }
 }
 const pos=g.getAttribute('position'),tex=g.getAttribute('uv');
 for(let i=0;i<pos.count;i++){
  assert.ok(Math.abs(pos.getX(i)/8-tex.getX(i))<1e-5);
  assert.ok(Math.abs(pos.getZ(i)/8-tex.getY(i))<1e-5);
 }
 let area=0;
 for(let i=0;i<g.index!.count;i+=3){
  const [a,b,c]=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(pos,g.index!.getX(i+k)));
  const normal=b.sub(a).cross(c.sub(a));assert.ok(normal.y<0,'winding preserved');area+=normal.length()/2;
 }
 assert.ok(Math.abs(area-(620*60-4*TUNNEL_CUT_HALF*(TUNNEL_END-TUNNEL_PORTAL)))<.04,'area conserved');
 mesh.material.dispose();g.dispose();
});

test('actual asphalt and path buffers leave no crossing pavement in the cut and retain valid culling ranges',()=>{
 const meta=JSON.parse(read('../../public/belle/pavement.json').toString()) as {groups:PavementPart[];stride:number};
 const source=Uint8Array.from(read('../../public/belle/pavement.bin')).buffer;
 const material=new T.MeshBasicMaterial({side:T.DoubleSide});
 let clipped=0;
 for(const part of meta.groups){
  if(!part.vertices)continue;
  const g=createPavementGeometry(source,part,meta.stride);
  const old=g.index!,ranges=cutTunnelGeometry(g,part.ranges),mesh=new T.Mesh(g,material);
  if(g.index!==old)clipped++;
  if(ranges?.length){
   const p=g.getAttribute('position');let start=0;
   for(const [end,x,y,z,X,Y,Z] of ranges){
    assert.ok(end>start&&end%3===0);
    for(let j=start;j<end;j++){
     const i=g.index!.getX(j),a=p.getX(i),b=p.getY(i),c=p.getZ(i);
     assert.ok(a>=x-.001&&a<=X+.001&&b>=y-.001&&b<=Y+.001&&c>=z-.001&&c<=Z+.001);
    }
    start=end;
   }
   assert.equal(start,g.index!.count);
  }
  for(const sign of [-1,1])for(const s of [24,31,43,81,116,122])for(const q of [-5,0,5]){
   assert.equal(hit(mesh,sign*s,q),false,part.kind+' at '+sign*s+','+q);
  }
  g.dispose();
 }
 assert.ok(clipped>0);material.dispose();
});

test('mapped sidewalks lose both visible and walkable faces only inside the excavation',()=>{
 const data=JSON.parse(read('./jeffersonSidewalks.json').toString()) as JeffersonSidewalkData;
 const walk=createJeffersonSidewalkSurface(data,()=>2,true);
 const scene=new T.Scene();walk.addToScene(scene);scene.updateMatrixWorld();
 assert.equal(walk.stats.rejectedTriangles,0);
 for(const [s,q,expected] of [[-26,0,false],[-26,-7,true],[-26,7,true],[21,0,true]] as const){
  assert.equal(hit(scene,s,q),expected);
  assert.equal(walk.sample(...tunnelWorld(s,q),2,{height:2,normal:{x:0,y:1,z:0}}),expected);
 }
 walk.dispose();
});

test('a long curb crossing the mouth is removed while the deck and distant signs remain',()=>{
 const box={y:2.1,w:.25,l:6,yaw:.5,h:.18,material:'curb' as const};
 const sign={y:4,w:2,h:1,yaw:0,title:'Grand',subtitle:'',kind:'street' as const};
 const plan:StreetPlan={boxes:[{...box,...v(-124,0)},{...box,...v(0,0)}],signs:[{...sign,...v(60,0)},{...sign,...v(200,0)}],stats:{},notes:[]};
 clearTunnelStreetDetails(plan);
 assert.deepEqual(plan.boxes,[{...box,...v(0,0)}]);assert.deepEqual(plan.signs,[{...sign,...v(200,0)}]);
});

test('rolling water uses the same oriented mask for the approaches and the road beneath Jefferson',()=>{
 const material=new T.MeshStandardMaterial();maskDistrictGround([material]);
 const program={...T.ShaderLib.standard,uniforms:{}} as Parameters<T.Material['onBeforeCompile']>[0];
 material.onBeforeCompile(program,{} as T.WebGLRenderer);
 assert.ok(program.fragmentShader.includes('deltaJefferson'));
 assert.ok(program.fragmentShader.includes('texture2D(detroitDry'));
 const axis=program.uniforms.jeffersonAxis.value as T.Vector4;
 for(const [s,q] of [[-120,-5.6],[0,0],[72,5],[130,8]]){
  const [x,z]=tunnelWorld(s,q),dx=x-axis.x,dz=z-axis.y;
  assert.ok(Math.abs(dx*axis.z+dz*axis.w-s)<1e-8);
  assert.ok(Math.abs(-dx*axis.w+dz*axis.z-q)<1e-8);
 }
 program.uniforms.detroitDry.value.dispose();material.dispose();
});
