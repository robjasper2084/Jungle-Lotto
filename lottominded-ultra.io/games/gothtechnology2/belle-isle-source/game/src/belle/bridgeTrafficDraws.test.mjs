import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group,InstancedMesh,Mesh,MeshStandardMaterial,PerspectiveCamera,Scene,SkinnedMesh,SpotLight} from 'three';
import {bridgeChryslerExteriors,bridgePatrolPrograms,bridgeMooredDraws,bridgeRoadDraws,bridgeTrafficDraws} from './bridgeTrafficDraws.ts';
import {warmTrafficPrograms} from './sceneWarmup.ts';

test('only the measured actor drawables compile in their live lighting scene',async()=>{
 const scene=new Scene(),jetson=new Group(),cadillac=new Group(),rider=new Group(),camera=new PerspectiveCamera();
 scene.add(jetson,cadillac,rider);
 function material(name){const m=new MeshStandardMaterial();m.name=name;return m;}
 const carbon=material('13 | Carbon fiber 2x2 twill'),generic=material('Material_1');
 const seat=new Mesh(undefined,carbon),body=new Mesh(undefined,[carbon,material('Master_Standard_Industrial_Paint')]);
 const tire=new Mesh(undefined,material('Whitewall and tread')),hoodie=new SkinnedMesh(undefined,generic);
 hoodie.name='DS_Hoodie_Woman_01_Hoodie_Surface_0';
 const upholstery=new Mesh(undefined,material('06 | Ivory seat upholstery'));
 const canopy=new Mesh(),dash=new Mesh();canopy.name='JetsonCanopyGlass';dash.name='Dash_Dynamic_Surface';
 const blur=new InstancedMesh(undefined,undefined,8);blur.name='Jetson_Rotor_Blur';blur.visible=false;
 const coachwork=new Mesh(undefined,material('Fleetwood silver'));
 jetson.add(seat,body,upholstery,canopy,dash,blur,new Mesh());cadillac.add(tire,coachwork,new Mesh());rider.add(hoodie,new Mesh(undefined,generic));
 jetson.visible=false;rider.visible=false;
 const draws=bridgeTrafficDraws(jetson,cadillac,rider);
 assert.deepEqual(draws,[seat,body,upholstery,canopy,dash,blur,tire,coachwork,hoodie]);
 const captured=[];
 const renderer={getContext:()=>({isContextLost:()=>false,getExtension:()=>null}),info:{programs:[]},
  compile(batch,view,lighting){assert.equal(view,camera);assert.equal(lighting,scene);batch.traverse(mesh=>captured.push(mesh));}};
 await warmTrafficPrograms(renderer,draws,camera,scene);
 assert.deepEqual(captured,draws);
 assert.equal(hoodie.parent,rider);assert.equal(seat.parent,jetson);
 assert.equal(hoodie.material,generic);assert.equal(jetson.visible,false);assert.equal(rider.visible,false);
 assert.deepEqual(bridgeTrafficDraws(undefined,undefined,undefined),[]);
});

test('the hidden Fleetwood warms its fitted suspension in each light layout without changing the car',async()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),car=new Group(),body=new Group();
 const fitted=new Mesh(undefined,new MeshStandardMaterial({vertexColors:true}));
 const unfitted=new Mesh(undefined,new MeshStandardMaterial());
 fitted.name=unfitted.name='PanelReveals';
 fitted.material.name=unfitted.material.name='Panel reveal';
 fitted.geometry.userData.suspension={corners:[]};
 car.visible=false;scene.add(car,new SpotLight());car.add(body);body.add(fitted,unfitted);
 const draws=bridgeTrafficDraws(undefined,car);
 assert.deepEqual(draws,[fitted]);
 const compiled=[];
 const renderer={getContext:()=>({isContextLost:()=>false,getExtension:()=>null}),info:{programs:[]},
  compile(batch,view,lighting){
   assert.equal(view,camera);assert.equal(lighting,scene);
   batch.traverse(mesh=>compiled.push([mesh,lighting.children.filter(o=>o.isSpotLight).length]));
  }};
 await warmTrafficPrograms(renderer,draws,camera,scene);
 for(let i=0;i<4;i++)scene.add(new SpotLight());
 await warmTrafficPrograms(renderer,draws,camera,scene);
 assert.deepEqual(compiled,[[fitted,1],[fitted,5]]);
 assert.equal(car.visible,false);assert.equal(fitted.parent,body);assert.equal(fitted.material.vertexColors,true);
});

test('bridge preparation selects only existing Chrysler exteriors in the enabled fleet',()=>{
 const scene=new Scene(),exterior=new Mesh();
 scene.userData.roadFleetEnabled=true;
 assert.deepEqual(bridgeChryslerExteriors(scene),[]);
 scene.userData.roadFleetVehicles=[{model:{exterior}}, {actor:{ride:{model:new Group()}}}, {}];
 assert.deepEqual(bridgeChryslerExteriors(scene),[exterior]);
 const patrol=new Mesh(),root=new Group();root.add(patrol);root.visible=false;
 scene.userData.roadFleetVehicles.push({kind:'dpd-utility',patrol:true,model:{root,exterior:patrol}});
 assert.deepEqual(bridgeChryslerExteriors(scene),[exterior,patrol]);
 assert.equal(root.visible,false);assert.equal(patrol.parent,root);
 scene.userData.roadFleetEnabled=false;
 assert.deepEqual(bridgeChryslerExteriors(scene),[]);
});

test('berth prelink includes original hull and mast but excludes hidden riders and other traffic',()=>{
 const scene=new Scene(),group=new Group(),pilot=new Group(),hull=new Mesh(),mast=new Mesh();
 group.userData.berth={};pilot.visible=false;pilot.add(new SkinnedMesh());hull.add(mast);
 group.add(hull,pilot);scene.add(group,new Mesh());
 assert.deepEqual(bridgeMooredDraws(scene),[hull,mast]);
 assert.equal(hull.parent,group);assert.equal(pilot.visible,false);
 group.visible=false;assert.deepEqual(bridgeMooredDraws(scene),[]);
});

test('approach prelink retains the transparent shoals independently of car traffic',()=>{
 const scene=new Scene(),shoals=new Mesh(),exterior=new Mesh();
 shoals.name='Jefferson transparent water shoals';scene.add(shoals);
 scene.userData.roadFleetVehicles=[{model:{exterior}}];
 assert.deepEqual(bridgeRoadDraws(scene),[shoals]);
 scene.userData.roadFleetEnabled=true;
 assert.deepEqual(bridgeRoadDraws(scene),[exterior,shoals]);
});

test('prepare the live patrol even when off camera without changing the four-car scene',()=>{
 const scene=new Scene(),root=new Group(),exterior=new Mesh(),lamp=new Mesh(),second=new Mesh(),contact=new Mesh();
 for(const part of [lamp,second]){part.material.vertexColors=true;part.material.toneMapped=false;part.visible=false;}
 contact.name='Road contact';contact.visible=false;
 root.add(exterior,new Mesh(),lamp,second,contact);root.visible=false;
 const others=[{model:{root,exterior:new Mesh()}},{},{patrol:true}];
 scene.userData.roadFleetVehicles=[...others,{patrol:true,model:{root,exterior}}];
 assert.deepEqual(bridgePatrolPrograms(scene),[]);
 scene.userData.roadFleetEnabled=true;
 assert.deepEqual(bridgePatrolPrograms(scene),[exterior,lamp,contact]);
 assert.equal(root.visible,false);assert.equal(lamp.visible,false);assert.equal(contact.visible,false);
 assert.equal(exterior.parent,root);assert.equal(scene.userData.roadFleetVehicles.length,4);
});
