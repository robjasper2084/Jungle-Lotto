import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {BoatController} from './boatController.ts';
import {JET_SKI_PROFILE} from './boatProfiles.ts';
import {JET_SKI_BERTH} from './boatClubPlan.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {BoatSpray} from './boatHullSpray.ts';

test('Blender jet ski dimensions, controls and cockpit match the playable rig',async()=>{
 const file=readFileSync(new URL('./jet-ski.glb',import.meta.url));
 const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(file).buffer,'');
 const bounds=new T.Box3().setFromObject(scene);
 const {x,y,z}=bounds.getSize(new T.Vector3());
 assert(Math.abs(x-JET_SKI_PROFILE.beam)<.02&&Math.abs(z-JET_SKI_PROFILE.length)<.02);
 assert(y<=JET_SKI_PROFILE.height&&bounds.min.y<0&&bounds.max.y>.85);
 const helm=scene.getObjectByName('Helm_Wheel')!,hip=scene.getObjectByName('Driver_Hip')!;
 assert(helm.getObjectByName('Handlebars'));
 assert(hip.position.z<helm.position.z&&hip.position.y<helm.position.y);
 assert(scene.getObjectByName('Driver_Eye')!.position.y>helm.position.y);
 const dash=scene.getObjectByName('Cockpit_Display') as T.Mesh;
 assert(dash.isMesh&&dash.geometry.getAttribute('uv'));
 for(const side of ['Port','Starboard'])assert(scene.getObjectByName('Nav_'+side));
});

test('jet ski planes from the actual club launch and leans into steering input',()=>{
 const terrain=new ParkTerrain(JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap);
 const c=new BoatController(terrain,undefined,'jetski'),start=JET_SKI_BERTH;
 c.reset(start.x,start.z,start.heading);
 for(let i=0;i<420;i++){
  c.advance(1/60,1,0,false);
  assert(!c.collision&&c.pose.speed<=JET_SKI_PROFILE.maxSpeed);
 }
 assert(c.pose.speed>30&&c.telemetry.planing===1);
 for(let i=0;i<30;i++)c.advance(1/60,1,-1,false);
 assert(c.telemetry.yawRate>0&&c.pose.roll<-.1);
 for(let i=0;i<150;i++)c.advance(1/60,0,0,true);
 assert(Math.abs(c.pose.speed)<.1);
});

test('fast craft disperse spray from bounded contact samples without emitting in air',t=>{
 const scene=new T.Scene(),c=new BoatController({} as ParkTerrain,undefined,'jetski');
 const spray=new BoatSpray(scene,true);
 t.after(()=>spray.dispose());
 c.reset(0,0,0);c.pose.speed=25;
 spray.update(.1,c,true);
 const cloud=scene.children[0] as T.Points<T.InstancedBufferGeometry>;
 assert(cloud.visible&&cloud.geometry.instanceCount>1);
 const active=spray.diagnostics();assert(active.active<=active.capacity&&active.emitted>0);
 c.waveState.airborne=true;spray.update(.1,c,true);
 assert.equal(spray.diagnostics().emitted,active.emitted);
 c.waveState.airborne=false;spray.update(.1,c,true,true);
 assert.equal(cloud.geometry.instanceCount,1);
});
