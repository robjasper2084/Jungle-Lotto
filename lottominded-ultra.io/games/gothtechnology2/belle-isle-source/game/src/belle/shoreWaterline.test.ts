import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {shorelineFooting} from './companionRocks.ts';
import {INLAND_WATER_DATUM} from './displayedWater.ts';
import {createShoreDetailPool,type ShoreInstance} from './shoreDetail.ts';
import {shoreStoneBound,shoreStoneGeometry,shoreStoneMaterial,shoreStoneTint} from './shoreStone.ts';
import {buildShoreStrata} from './shoreStrata.ts';
import type {ParkMap,Point} from './terrain.ts';

const texture=new T.Texture();
const material=()=>shoreStoneMaterial({dry:texture,wet:texture,scree:texture});

test('both garden ledges and natural canal rocks use the inland water level',()=>{
 const points:Point[]=[[0,0],[100,0],[100,100],[0,100],[0,0]];
 for(const name of ['Lake Tacoma','Canal']){
  const water:ParkMap['water']=[{name,id:name,points,holes:[]}];
  const conservatory={center:[50,50]} as ParkMap['conservatory'];
  const {stones,sedges,gardenEdge}=buildShoreStrata({water,waterSources:water,conservatory} as ParkMap);
  assert.equal(gardenEdge.some(Boolean),name==='Lake Tacoma');
  assert(stones.length>0);
  assert(stones.every(s=>s.waterDatum===INLAND_WATER_DATUM));
  assert(sedges.every(s=>s.waterDatum===undefined));
 }
});

test('the inland flag survives float32 storage and preserves every tint, including zero red',()=>{
 const scratch=new T.Color();
 for(const hex of [0,0x00ffff,0x014563,0x716b68,0xffffff]){
  const inland=Float32Array.from(shoreStoneTint(scratch,hex,INLAND_WATER_DATUM).toArray());
  assert(inland[0]<0);
  inland[0]=inland[0]<-1?0:-inland[0];
  const river=Float32Array.from(shoreStoneTint(scratch,hex).toArray());
  assert.deepEqual(river,Float32Array.from(new T.Color(hex).toArray()));
  assert.deepEqual(inland,river);
 }
});

test('mixed-water batches preserve the datum, world position and footing across quality changes',()=>{
 const scene=new T.Scene(),standard=shoreStoneGeometry(),near=shoreStoneGeometry('near'),distant=shoreStoneGeometry('distant');
 const viewBound=shoreStoneBound(standard).union(shoreStoneBound(near)).union(shoreStoneBound(distant));
 const river:ShoreInstance={x:-2,y:1,z:0,yaw:0,sx:1,sy:1,sz:1,color:0x817369};
 const inland:ShoreInstance={...river,x:2,waterDatum:INLAND_WATER_DATUM};
 const stones=[river,inland],skin=material();
 const pool=createShoreDetailPool(scene,standard,skin,stones,'rocks','Stone',{near,distant,viewBound});
 const footing=shorelineFooting(stones,standard,near);
 const original=shorelineFooting([river,{...river,x:2}],standard,near);
 const camera=new T.PerspectiveCamera(60,1,.1,1000),group=new T.Group();
 const renderer={shadowMap:{type:T.PCFShadowMap},getRenderTarget:()=>null} as T.WebGLRenderer;
 for(const [quality,z] of [['automatic',18],['high',18],['high',100],['high',240],['smooth',18]] as const){
  camera.position.set(0,1,z);camera.updateMatrixWorld();
  pool.setQuality(quality);pool.update(0,z);scene.updateMatrixWorld();
  scene.onBeforeRender(renderer,scene,camera,standard,skin,group);
  const draws:T.InstancedMesh[]=[];
  scene.traverseVisible(node=>{if(node instanceof T.InstancedMesh)draws.push(node);});
  assert.equal(draws.length,1);
  const [mesh]=draws;
  assert.equal(mesh.count,2);
  assert.equal(mesh.geometry,quality==='high'?(z<64?near:z>220?distant:standard):standard);
  footing.quality(quality);original.quality(quality);
  for(let i=0;i<mesh.count;i++){
   const pose=new T.Matrix4();mesh.getMatrixAt(i,pose);
   const [x,y,worldZ]=new T.Vector3().setFromMatrixPosition(pose).toArray();
   assert.deepEqual([x,y,worldZ],[stones[i].x,1,0]);
   assert.equal(mesh.instanceColor!.getX(i)<0,x===inland.x);
   assert(Number.isFinite(footing.top(x,worldZ)));
   assert.equal(footing.top(x,worldZ),original.top(x,worldZ));
  }
  scene.onAfterRender(renderer,scene,camera,standard,skin,group);
 }
});

test('the assembled standard shader offsets both wetness checks without moving the texture projection',()=>{
 const skin=material();
 const shader={...T.ShaderLib.standard,uniforms:{}} as Parameters<typeof skin.onBeforeCompile>[0];
 skin.onBeforeCompile(shader,{} as T.WebGLRenderer);
 const {vertexShader,fragmentShader}=shader;
 assert(vertexShader.includes('rockHeightAboveWater=rockWorld.y;'));
 assert(vertexShader.includes('if(instanceColor.r<0.)'));
 assert(vertexShader.includes('vColor.r=instanceColor.r < -1. ? 0. : -vColor.r;'));
 assert(vertexShader.includes(`rockHeightAboveWater-=${INLAND_WATER_DATUM};`));
 assert(fragmentShader.includes('if(rockHeightAboveWater>'));
 assert(fragmentShader.includes('smoothstep(.11,.84,rockHeightAboveWater+'));
 assert(fragmentShader.includes('vec3 point=rockWorld*.85;'));
 assert(fragmentShader.includes('vec3 dx=dFdx(point),dy=dFdy(point);'));
});
