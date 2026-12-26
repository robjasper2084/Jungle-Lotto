import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Group,InstancedMesh,Mesh,MeshStandardMaterial,PerspectiveCamera,Scene,SkinnedMesh} from 'three';
import {bridgeChryslerExteriors,bridgePatrolPrograms,bridgeMooredDraws,bridgeRoadDraws,bridgeTrafficDraws} from './bridgeTrafficDraws.ts';
import {warmTrafficPrograms} from './sceneWarmup.ts';

test('a hidden Fleetwood warms the fitted suspension variant in both bridge light layouts',async()=>{
 const scene=new Scene(),car=new Group(),body=new Group(),view=new PerspectiveCamera();
 const panel=new Mesh(undefined,new MeshStandardMaterial({vertexColors:true}));
 panel.name='PanelReveals';car.visible=false;body.add(panel,new Mesh());car.add(body);scene.add(car);
 const draws=bridgeTrafficDraws(undefined,car);
 assert.deepEqual(draws,[panel]);
 const seen=[];
 const renderer={getContext:()=>({isContextLost:()=>false,getExtension:()=>null}),info:{programs:[]},compile(root,camera,world){
  assert.equal(camera,view);assert.equal(world,scene);
  root.traverse(o=>{if(o.isMesh)seen.push([o===panel,o.material.vertexColors,world.userData.layout]);});
 }};
 for(const layout of ['club','approach']){
  scene.userData.layout=layout;await warmTrafficPrograms(renderer,draws,view,scene);
 }
 assert.deepEqual(seen,[[true,true,'club'],[true,true,'approach']]);
 assert.equal(panel.parent,body);assert.equal(car.visible,false);
});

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
