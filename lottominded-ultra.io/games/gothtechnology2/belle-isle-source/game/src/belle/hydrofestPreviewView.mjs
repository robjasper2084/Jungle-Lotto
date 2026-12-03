import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HydrofestPreviewRace} from './hydrofestPreviewRace.mjs';
import {auditDetroitCourse} from './hydrofestDetroitCourse.mjs';
import {planHydrofestFestival} from './hydrofestFestival.mjs';
import {createFestivalScene} from './hydrofestFestivalView.mjs';
import {HydrofestCallouts} from './hydrofestRacePresentation.mjs';
import {HydrofestPreviewAudio} from './hydrofestPreviewAudio.mjs';
import {HydrofestPreviewWeekend} from './hydrofestPreviewWeekend.mjs';
import {hydroTeam} from './hydrofestTeams.mjs';
import {createHydroTeamStyler} from './hydrofestTeamView.mjs';
import {createHydroWakeView} from './hydrofestWakeView.mjs';
import {createHydroWaterfront} from './hydrofestWaterfrontView.mjs';
import {createHydroScenery,createHydroGroundMaterial} from './hydrofestSceneryView.mjs';
import {createHydroEnvironment} from './hydrofestEnvironmentView.mjs';
import {loadHydroAssetBytes,loadHydroAssetBuffer,releaseHydroAssetBytes,getHydroAssetStats} from './hydrofestAssetBundle.mjs';
import {shareHydroFleetTextures} from './hydrofestFleetTextureSharing.mjs';
import {hydroSceneReady,nextHydroCamera,HYDRO_CAMERA_LABELS} from './hydrofestSceneReadiness.mjs';
import {HydrofestDeviceProbe} from './hydrofestDeviceProbe.mjs';
import {MAX_REVIEW_ZIP_BYTES,reviewEntryAllowed,validateReviewArchive,selectReviewLod} from './hydrofestReviewPack.mjs';
const $=id=>document.getElementById(id),colors=[0x67d9ff,0xffa44b,0x9deb83,0xff809c,0xd2a5ff,0xf4da6f],keys=new Set();
const clip=(n,a,b)=>Math.max(a,Math.min(b,n)),pct=n=>Math.round(n*100)+'%',deg=n=>Math.round(n*180/Math.PI)+'°';
const time=ms=>{if(ms===null||!Number.isFinite(ms))return '—';const m=Math.max(0,Math.floor(ms));return String(Math.floor(m/60000)).padStart(2,'0')+':'+String(Math.floor(m/1000)%60).padStart(2,'0')+'.'+String(m%1000).padStart(3,'0');};
const view=$('view'),map=$('map').getContext('2d'),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let deviceProbe=null,environment=null,scenery=null,sceneryPending=false,sceneryError=null;
let initializing=true,preparing=false,preparationVersion=0,preparationError=null;
const frameTarget=new T.Vector3(),frameDesired=new T.Vector3();
function readyToRace(){return hydroSceneReady({initializing,preparing,waterfrontPending,sceneryPending});}
let reviewAssets=null,reviewTextureSharing=null,reviewBusy=false,modelVariants=[],reviewLods=[],teamStyler=null,teamDecals=[],wakeView=null,waterfront=null,waterfrontPending=false,waterfrontError=null,lastWeekendKey='';
let festivalView=null,mappedFestivalPlan=null;const festivalAudio=new HydrofestPreviewAudio(),callouts=new HydrofestCallouts(),audioForward=new T.Vector3();
let race,renderer,scene,camera,asset,detroitMap=null,detroitAudit=null,courseGroup=null,models=[],cameraMode=0,lastFrame=null,lastRaceClock=0,nextHud=0,spray,lastResultKey='';
const limit=1536,positions=new Float32Array(limit*3),velocity=new Float32Array(limit*3),age=new Float32Array(limit),life=new Float32Array(limit),alpha=new Float32Array(limit),radius=new Float32Array(limit),birthRadius=new Float32Array(limit),carry=new Float32Array(6);
let sprayHead=0,spraySerial=0;
function resetSpray(){life.fill(0);age.fill(0);alpha.fill(0);radius.fill(0);birthRadius.fill(0);carry.fill(0);positions.fill(0);sprayHead=0;spraySerial=0;if(spray){spray.geometry.attributes.position.needsUpdate=true;spray.geometry.attributes.opacity.needsUpdate=true;spray.geometry.attributes.radius.needsUpdate=true;}}
function createSpray(){
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));geo.setAttribute('opacity',new T.BufferAttribute(alpha,1).setUsage(T.DynamicDrawUsage));geo.setAttribute('radius',new T.BufferAttribute(radius,1).setUsage(T.DynamicDrawUsage));
 const mat=new T.ShaderMaterial({uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),pointScale:{value:renderer.domElement.height*.5}},transparent:true,depthWrite:false,fog:true,vertexShader:`
 attribute float opacity;
 attribute float radius;
 uniform float pointScale;
 varying float a;
 #include <fog_pars_vertex>
 void main(){
  a=opacity;vec4 mvPosition=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mvPosition;
  gl_PointSize=a>.0005?clamp(radius*pointScale*projectionMatrix[1][1]/max(1.,-mvPosition.z),1.,64.):1.;
  #include <fog_vertex>
 }`,fragmentShader:`
 varying float a;
 #include <fog_pars_fragment>
 void main(){
  vec2 uv=gl_PointCoord-.5;float distance2=dot(uv,uv)*4.;
  if(a<=.0005||distance2>=1.)discard;
  float feather=exp(-3.6*distance2)*(1.-smoothstep(.58,1.,distance2));
  gl_FragColor=vec4(.91,.97,1.,a*feather);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
 }`});
 spray=new T.Points(geo,mat);spray.name='Bounded hydroplane droplets and mist';spray.frustumCulled=false;scene.add(spray);
}
function updateSpray(s,dt){
 if(spray)spray.material.uniforms.pointScale.value=renderer.domElement.height*.5;
 if(!(dt>0))return;
 for(let i=0;i<limit;i++){const k=i*3;age[i]+=dt;if(age[i]>=life[i]||life[i]<=0){alpha[i]=0;continue;}velocity[k+1]-=9.81*dt;for(let j=0;j<3;j++)positions[k+j]+=velocity[k+j]*dt;const u=age[i]/life[i],droplet=birthRadius[i]<.4;radius[i]=birthRadius[i]*(1+u*(droplet?.25:1.6));alpha[i]=positions[k+1]>.02?(droplet?.64:.38)*Math.min(1,age[i]/.075)*(1-u):0;}
 for(let b=0;b<s.boats.length;b++){
  const boat=s.boats[b],p=boat.pose,t=p.roosterTail,active=s.session.boats[b].status;
  if(boat.retired||!['active','waiting'].includes(active)||t.intensity<.02)continue;
  carry[b]+=dt*t.intensity*(reduced?12:60);
  while(carry[b]>=1){carry[b]--;const i=sprayHead++%limit,k=i*3,n=spraySerial++,dx=Math.sin(p.heading),dz=Math.cos(p.heading),lateral=Math.sin(n*2.399)*.5,up=Math.sqrt(2*9.81*Math.max(.1,t.heightM)),duration=2*up/9.81,forward=p.groundSpeedMps-t.lengthM/duration;
   positions[k]=p.x-dx*4.3+dz*lateral;positions[k+1]=.08;positions[k+2]=p.z-dz*4.3-dx*lateral;
   velocity[k]=dx*forward+dz*lateral*3;velocity[k+1]=up*(.84+.16*Math.cos(n));velocity[k+2]=dz*forward-dx*lateral*3;age[i]=0;life[i]=duration;alpha[i]=0;birthRadius[i]=n%4===0?.22+(1+Math.sin(n*1.73))*.07:.64+(1+Math.cos(n*1.17))*.14;radius[i]=birthRadius[i];
  }
 }
 spray.geometry.attributes.position.needsUpdate=true;spray.geometry.attributes.opacity.needsUpdate=true;spray.geometry.attributes.radius.needsUpdate=true;
}
function requestWaterfront(course){
 camera.far=course.synthetic?4500:10000;camera.updateProjectionMatrix();scene.fog.near=course.synthetic?220:650;scene.fog.far=course.synthetic?2600:9000;
 if(waterfront)waterfront.group.visible=!course.synthetic;
 if(course.synthetic){$('waterfront-status').textContent='Training oval · no Detroit architecture';return;}
 if(waterfront){$('waterfront-status').textContent='Detroit exteriors: '+waterfront.loaded.map(x=>x.id).join(', ')+' · '+waterfront.facades+' mapped facades'+(waterfront.errors.length?' · '+waterfront.errors.join('; '):'');return;}
 if(waterfrontError){$('waterfront-status').textContent=waterfrontError;return;}
 if(waterfrontPending)return;waterfrontPending=true;$('waterfront-status').textContent='Verifying and loading original Detroit exterior assets…';
 void createHydroWaterfront(detroitMap,course).then(result=>{waterfront=result;scene.add(result.group);waterfrontPending=false;requestWaterfront(race.course);void prepareScene();updateHud(race.snapshot());},e=>{waterfrontPending=false;waterfrontError='Waterfront unavailable: '+String(e);$('waterfront-status').textContent=waterfrontError;void prepareScene();updateHud(race.snapshot());});
}
function courseMesh(course){
 if(courseGroup){scene.remove(courseGroup);courseGroup.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();if(o.isInstancedMesh)o.dispose();}});}
 festivalView=null;
 courseGroup=new T.Group();scene.add(courseGroup);
 const coursePoint=course.coursePoint,PREVIEW_COURSE=course,PREVIEW_GATES=course.gates;
 if(!course.synthetic&&detroitMap){
  for(const ring of [detroitMap.mainland,detroitMap.island,...detroitMap.outerIslets.map(i=>i.points)]){
   const shape=new T.Shape();ring.forEach(([x,z],i)=>i?shape.lineTo(x,z):shape.moveTo(x,z));shape.closePath();
   const land=new T.Mesh(new T.ShapeGeometry(shape),createHydroGroundMaterial());land.rotation.x=Math.PI/2;land.position.y=.12;courseGroup.add(land);
  }
  mappedFestivalPlan??=planHydrofestFestival(detroitMap,course);
  if(mappedFestivalPlan.sites.length){festivalView=createFestivalScene(mappedFestivalPlan,{reduced});courseGroup.add(festivalView.group);}
 }
 $('festival-status').textContent=festivalView?'Provisional festival · '+festivalView.counts.spectators+' spectators · '+festivalView.counts.crew+' crew · synthesized audio':'Training oval · no festival structures · synthesized audio';

 const buoyGeo=new T.CylinderGeometry(.65,.9,1.1,12),mat=new T.MeshStandardMaterial({color:0xffffff,roughness:.5}),markers=[];
 for(let i=0;i<96;i++){for(const sign of [-1,1]){const p=coursePoint(PREVIEW_COURSE.lengthM*i/96,sign*PREVIEW_COURSE.widthM/2);markers.push({p,c:sign<0?0xff5b40:0x70da8b,y:.6,scale:1});}}
 PREVIEW_GATES.forEach((g,i)=>{for(const p of [g.a,g.b])markers.push({p,c:i===0?0xffde72:0xffffff,y:1.25,scale:2});});
 const mesh=new T.InstancedMesh(buoyGeo,mat,markers.length),m=new T.Matrix4(),q=new T.Quaternion(),v=new T.Vector3(),scale=new T.Vector3();
 markers.forEach(({p,c,y,scale:k},i)=>{v.set(p.x,y,p.z);scale.set(k,k,k);m.compose(v,q,scale);mesh.setMatrixAt(i,m);mesh.setColorAt(i,new T.Color(c));});courseGroup.add(mesh);
 const g=PREVIEW_GATES[0],line=new T.Mesh(new T.PlaneGeometry(Math.hypot(g.a.x-g.b.x,g.a.z-g.b.z),1.8),new T.MeshBasicMaterial({color:0xf8dfad,transparent:true,opacity:.7,side:T.DoubleSide}));line.rotation.x=-Math.PI/2;line.rotation.z=-Math.atan2(g.b.z-g.a.z,g.b.x-g.a.x);line.position.set((g.a.x+g.b.x)/2,.025,(g.a.z+g.b.z)/2);courseGroup.add(line);
}
function requestScenery(course){
 if(scenery)scenery.group.visible=!course.synthetic;
 if(course.synthetic||scenery||sceneryPending||sceneryError){refreshSceneryStatus();return;}
 sceneryPending=true;
 refreshSceneryStatus();
 void createHydroScenery(detroitMap,course,{groundY:.12,maxAnisotropy:Math.min(4,renderer.capabilities.getMaxAnisotropy())}).then(result=>{
  scenery=result;scene.add(result.group);sceneryPending=false;result.group.visible=!race.course.synthetic;
  if(result.errors.length)sceneryError=result.errors.join('; ');
  refreshSceneryStatus();void prepareScene();
 },error=>{sceneryPending=false;sceneryError=String(error);refreshSceneryStatus();void prepareScene();});
}
function refreshSceneryStatus(){
 const element=$('scenery-status');if(!element)return;
 element.textContent=race?.course.synthetic?'Training oval · no Detroit scenery':sceneryError?'Scenery incomplete: '+sceneryError:sceneryPending?'Loading original MacArthur Bridge and mapped tree canopy…':scenery?'Detailed MacArthur Bridge · '+(scenery.stats.trees?.instances??0).toLocaleString()+' mapped trees':'Original Detroit scenery';
 if(environment?.stats.errors.length)element.textContent+=' · '+environment.stats.errors.join('; ');
}
async function prepareScene(){
 if(initializing||waterfrontPending||sceneryPending||!race)return;
 const version=++preparationVersion;preparing=true;preparationError=null;updateHud(race.snapshot());
 try{
  // Finish startup texture/program work before releasing timed gameplay.
  const textures=new Set();scene.traverse(object=>{for(const material of object.material?(Array.isArray(object.material)?object.material:[object.material]):[])for(const value of Object.values(material))if(value?.isTexture)textures.add(value);});
  for(const texture of textures)renderer.initTexture(texture);
  if(renderer.compileAsync)await renderer.compileAsync(scene,camera);
  if(version!==preparationVersion)return;
  draw(race.snapshot(),0);lastFrame=null;
 }catch(error){preparationError=String(error);console.error('Hydrofest scene preparation:',error);}
 finally{if(version===preparationVersion){preparing=false;updateHud(race.snapshot());}}
}
function drawMap(s){
 const PREVIEW_COURSE=race.course,PREVIEW_GATES=race.course.gates,coursePoint=race.course.coursePoint;
 const w=map.canvas.width,h=map.canvas.height,k=Math.min((w-18)/(2*(PREVIEW_COURSE.radiusM+80)),(h-18)/(PREVIEW_COURSE.straightM+2*PREVIEW_COURSE.radiusM+160));
 const pos=p=>{const q=race.course.toLocal(p);return [w/2+q.x*k,h/2+q.z*k];};
 map.fillStyle='#102f43';map.fillRect(0,0,w,h);
 if(!race.course.synthetic&&detroitMap){map.fillStyle='#436746';for(const ring of [detroitMap.mainland,detroitMap.island,...detroitMap.outerIslets.map(i=>i.points)]){map.beginPath();ring.forEach(([x,z],i)=>{const p=pos({x,z});if(i===0)map.moveTo(...p);else map.lineTo(...p);});map.closePath();map.fill();}}

 for(const lane of [-PREVIEW_COURSE.widthM/2,0,PREVIEW_COURSE.widthM/2]){map.beginPath();for(let i=0;i<=180;i++){const a=pos(coursePoint(i*PREVIEW_COURSE.lengthM/180,lane));if(i===0)map.moveTo(...a);else map.lineTo(...a);}map.closePath();map.strokeStyle=lane?'#648b9e':'#284f66';map.lineWidth=lane?1.5:1;map.stroke();}
 PREVIEW_GATES.forEach((g,i)=>{map.beginPath();map.moveTo(...pos(g.a));map.lineTo(...pos(g.b));map.strokeStyle=i===s.player.nextGate?'#f5d56f':'#537184';map.lineWidth=i===s.player.nextGate?2.5:1;map.stroke();});
 s.boats.forEach(b=>{if(b.retired)return;const [x,y]=pos(b.pose),team=hydroTeam(b.id,$('team').value);map.beginPath();map.arc(x,y,b.id==='player'?4.2:3,0,Math.PI*2);map.fillStyle='#'+team.color.toString(16).padStart(6,'0');map.fill();if(b.id==='player'){map.strokeStyle='#fff';map.stroke();}});
}
function updateHud(s){
 const p=s.player,t=p.telemetry,session=s.session,team=hydroTeam('player',$('team').value);
 $('team-label').textContent='U-'+team.number+' · '+team.name;
 $('wake-status').textContent=s.wake?'Physical wakes · '+s.wake.affectedSamples.toLocaleString()+' contact-field samples affected':'Calm-water physics';
 const weekend=s.weekend;$('weekend-panel').hidden=!weekend;$('next-session').hidden=!weekend;$('next-session').disabled=reviewBusy||!weekend?.canNext;
 if(weekend){const key=JSON.stringify(weekend);if(lastWeekendKey!==key){lastWeekendKey=key;const stage=session.mode==='qualifying'?'Qualifying':session.mode==='heat'?'Preliminary heat '+(weekend.completedSession?.state===session.state&&session.state!=='open'?weekend.completedSession.round:weekend.round)+'/4':'Gold Cup final';$('weekend-status').textContent=weekend.playerEliminated?'Player eliminated in qualifying':weekend.phase==='complete'?(weekend.winner?'Champion: '+hydroTeam(weekend.winner,$('team').value).name:'No classified champion'):stage+(weekend.canNext?' · next session ready':'');$('next-session').textContent=session.state==='aborted'?'Retry session':'Next championship session';$('weekend-points').replaceChildren();for(const [id,points] of Object.entries(weekend.points).sort((a,b)=>b[1]-a[1])){const li=document.createElement('li'),team=hydroTeam(id,$('team').value);li.textContent='U-'+team.number+' '+team.name+' · '+points+' pts';$('weekend-points').append(li);}}}
 $('speed').textContent=Math.round(t.groundSpeedMps*2.236936);
 $('standing').textContent='P'+p.position+' / '+p.fieldSize+' · Lap '+Math.min(p.laps,session.targetLaps)+' / '+session.targetLaps+(p.extraLaps?' + penalty lap':'');
 $('best').textContent=time(p.bestLapMs);$('lap').textContent=time(p.liveLapMs);$('n2').textContent=pct(t.spool);$('heat').textContent=pct(t.temperatureLoad);$('attitude').textContent=deg(t.pitch)+' / '+deg(t.roll);$('risk').textContent=pct(t.blowoverRisk);$('gate').textContent=(p.nextGate+1)+' / '+race.course.gates.length;$('penalty').textContent=p.extraLaps?'+'+p.extraLaps+' lap':'—';
 $('flag').textContent=session.state==='closed'?'CHECKERED FLAG':session.state==='aborted'?'RED FLAG':session.countdownMs>0?'FLYING START COUNTDOWN':p.status==='finished'?'PLAYER FINISHED':p.status==='dnf'||p.status==='dns'?'PLAYER RETIRED':'GREEN FLAG';
 $('clock').textContent=time(session.countdownMs>0?session.countdownMs:session.clockMs-10000);
 $('message').textContent=session.state==='open'?(s.paused?'Paused — press Start / Resume':p.status==='finished'?'Waiting for the rest of the field':'Clear gates in order. Stay between the buoys.'):'Race session ended.';
 const call=callouts.update(s);if(call){$('race-callout').textContent=call.message;try{festivalAudio.speak(call);}catch(e){console.warn('Commentary unavailable:',e);}}
 const event=[...s.events].reverse().find(e=>e.id==='player');$('notice').textContent=s.reason||event?.message||'Keep within the marked course.';
 const incompleteScene=environment?.stats.errors.length||!race.course.synthetic&&(sceneryError||waterfrontError||waterfront?.errors.length);
 if(incompleteScene)$('notice').textContent='Some scenery could not load. Open Setup for details.';
 const resultKey=JSON.stringify(s.results);if(resultKey!==lastResultKey){lastResultKey=resultKey;$('results').replaceChildren();for(const r of s.results??[]){const li=document.createElement('li');const team=hydroTeam(r.id,$('team').value);li.textContent='U-'+team.number+' '+team.name+' · '+r.status.toUpperCase()+' · '+time(r.elapsedMs)+' · '+r.points+' pts'+(session.mode==='qualifying'?(r.eligible?' · qualified':' · not qualified'):'');$('results').append(li);}}
 $('start').textContent=session.state!=='open'?'Race ended':s.paused?(session.clockMs===0?'Start race':'Resume'):'Pause';$('start').disabled=reviewBusy||!readyToRace()||!!preparationError||session.state!=='open';
 if(initializing||preparing||sceneryPending||waterfrontPending)$('start').textContent='Preparing scene…';
 if(preparationError){$('start').textContent='Scene unavailable';$('notice').textContent=preparationError;}
 $('reset').disabled=reviewBusy;
 const locked=configurationLocked(s);
 for(const id of ['course','laps','field','handling','event-mode','team','wakes','wake-drill'])$(id).disabled=reviewBusy||locked;
 $('laps').disabled||=$('event-mode').value==='weekend';$('wake-drill').disabled||=$('event-mode').value==='weekend'||!$('wakes').checked;
 $('reset').textContent=weekend?'Restart weekend':'Reset';
 $('review-load').disabled=reviewBusy||locked;
 $('review-original').disabled=reviewBusy||locked||!reviewAssets;
 $('device-record').disabled=!deviceReady(s)||!!deviceProbe&&deviceProbe.phase!=='done';$('device-report').disabled=!deviceProbe||deviceProbe.phase!=='done';
 if(deviceProbe)$('device-status').textContent=deviceProbe.phase==='measuring'?'Recording every frame interval for 90 seconds…':deviceProbe.phase==='classification'?'Measurement complete; awaiting six-boat classification…':(deviceProbe.report.passed?'Device preview check passed.':'Device preview check did not pass.')+' Save the report for review.';
 drawMap(s);
}
function clearInputs(){keys.clear();document.querySelectorAll('[data-held]').forEach(b=>delete b.dataset.held);}
function configurationLocked(s){return s.session.clockMs>0&&s.session.state==='open'||!!s.weekend&&(s.weekend.canNext||s.weekend.history.length>0&&s.weekend.phase!=='complete'&&!s.weekend.playerEliminated);}
function reset(){
 if(reviewBusy)return;
 const options={mode:$('handling').value,laps:Number($('laps').value),opponents:Number($('field').value),courseId:$('course').value,map:detroitMap,wake:$('wakes').checked,wakeDrill:$('wakes').checked&&$('wake-drill').checked};
 race=$('event-mode').value==='weekend'?new HydrofestPreviewWeekend(options):new HydrofestPreviewRace(options);prepareSession();
}
function prepareSession(){
 deviceProbe?.cancel('Race or fleet reset during device recording');
 clearInputs();resetSpray();wakeView?.reset();festivalAudio.silence();festivalAudio.cancelSpeech();callouts.reset();$('race-callout').textContent='Race control ready.';lastWeekendKey='';
 courseMesh(race.course);requestWaterfront(race.course);requestScenery(race.course);
 if(!festivalView&&cameraMode===3||race.course.synthetic&&cameraMode===4)cameraMode=0;
 $('camera').textContent=HYDRO_CAMERA_LABELS[cameraMode];
 $('course-label').textContent=race.course.synthetic?'Development preview · synthetic 2.72-mile test oval':'Map-fitted Detroit River · 2.72 mi · provisional buoys / unverified depth';
 for(const model of models)scene.remove(model);models=[];modelVariants=[];reviewLods=[];teamDecals=[];teamStyler?.dispose();teamStyler=createHydroTeamStyler();
 for(const boat of race.snapshot().boats){
  const model=new T.Group(),team=hydroTeam(boat.id,$('team').value);
  const variants=(reviewAssets?(boat.id==='player'?[reviewAssets[0]]:reviewAssets):[asset]).map(src=>src.clone(true));
  const decals=[];variants.forEach((child,j)=>{decals.push(teamStyler.style(child,team,!!reviewAssets));child.visible=j===0;model.add(child);});
  scene.add(model);models.push(model);modelVariants.push(variants);reviewLods.push(0);teamDecals.push(decals);
 }
 lastRaceClock=0;lastFrame=null;nextHud=0;lastResultKey='';updateHud(race.snapshot());if(!initializing)void prepareScene();
}
function toggle(){if(reviewBusy||!race||!readyToRace()||preparationError||race.snapshot().session.state!=='open')return;clearInputs();lastFrame=null;race.setPaused(!race.paused);if(race.paused){festivalAudio.silence();festivalAudio.cancelSpeech();}updateHud(race.advance(0));}
function changeView(){cameraMode=nextHydroCamera(cameraMode,!!festivalView,race.course.synthetic);$('camera').textContent=HYDRO_CAMERA_LABELS[cameraMode];}
function draw(s,dt){
 s.boats.forEach((boat,i)=>{const p=boat.pose,model=models[i],status=s.session.boats[i].status;model.visible=!boat.retired&&(boat.id==='player'||status!=='finished');model.position.set(p.x,p.y+.136,p.z);model.rotation.set(-p.pitch,p.heading,-p.roll,'YXZ');});
 const p=s.player.telemetry,dx=Math.sin(p.heading),dz=Math.cos(p.heading),target=frameTarget.set(p.x+dx*26,p.y+1.5,p.z+dz*26);
 const fov=cameraMode===4?48:cameraMode===1?68:56;if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
 if(cameraMode===1&&!s.boats[s.playerIndex].retired){models[s.playerIndex].updateMatrixWorld(true);const eye=models[s.playerIndex].getObjectByName('Driver_Eye');if(eye){eye.getWorldPosition(camera.position);target.set(p.x+dx*40,p.y+1.4+Math.sin(p.pitch)*25,p.z+dz*40);}else camera.position.set(p.x,p.y+1.5,p.z);models[s.playerIndex].visible=false;}
 else if(cameraMode===2){camera.position.set(p.x-dx*80,p.y+115,p.z-dz*80);}
 else if(cameraMode===3&&festivalView){const stand=mappedFestivalPlan.sites.find(site=>site.kind==='stand')??mappedFestivalPlan.sites[0];const observer=race.course.toWorld(stand.localX-stand.side*(stand.depth/2-1),stand.localZ);camera.position.set(observer.x,3.2,observer.z);target.set(p.x,p.y+1,p.z);}
 else if(cameraMode===4&&!race.course.synthetic){
  const b=detroitMap.bridge,bx=(b.a[0]+b.b[0])/2,bz=(b.a[1]+b.b[1])/2,length=Math.max(1,Math.hypot(p.x-bx,p.z-bz)),nx=(p.x-bx)/length,nz=(p.z-bz)/length;
  camera.position.set(p.x+nx*23,p.y+3.9,p.z+nz*23);target.set(p.x-nx*105,p.y+2.1,p.z-nz*105);
 }
 else{const desired=frameDesired.set(p.x-dx*18,p.y+4.3,p.z-dz*18);if(!Number.isFinite(camera.position.x)||camera.position.distanceTo(desired)>100)camera.position.copy(desired);else camera.position.lerp(desired,1-Math.exp(-Math.max(dt,.016)*9));}
 camera.lookAt(target);
 if(reviewAssets){for(let i=0;i<models.length;i++){if(i===s.playerIndex||!models[i].visible)continue;const lod=selectReviewLod(reviewLods[i],camera.position.distanceTo(models[i].position));if(lod!==reviewLods[i]){modelVariants[i][reviewLods[i]].visible=false;modelVariants[i][lod].visible=true;reviewLods[i]=lod;}}}
 festivalView?.update(s.session.clockMs);wakeView?.update(s.session.clockMs,()=>race.wakes);
 environment?.update(s.session.clockMs/1000,camera,dt);
 renderer.render(scene,camera);
 if(festivalAudio.enabled){try{camera.getWorldDirection(audioForward);festivalAudio.update(s,festivalView?mappedFestivalPlan.sites:[],camera.position,audioForward,performance.now());}catch(e){festivalAudio.disable();$('festival-sound').textContent='Enable sound';$('festival-status').textContent='Audio unavailable: '+String(e);}}
}
function canSwapFleet(){return !!race&&!reviewBusy&&!configurationLocked(race.snapshot());}
function disposeReviewFleet(fleet){
 if(!fleet)return;
 const geometries=new Set(),materials=new Set(),textures=new Set();
 for(const root of fleet)root.traverse(node=>{if(node.geometry)geometries.add(node.geometry);for(const material of node.material?(Array.isArray(node.material)?node.material:[node.material]):[]){materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value);}});
 for(const geometry of geometries)geometry.dispose();
 for(const material of materials)material.dispose();
 for(const texture of textures)texture.dispose();
}
async function loadLocalReview(file){
 if(!file||!canSwapFleet())return;
 if(file.size<=0||file.size>MAX_REVIEW_ZIP_BYTES){$('review-status').textContent='Review ZIP rejected: expected the supplied pack, under 8 MiB.';return;}
 reviewBusy=true;clearInputs();race.setPaused(true);$('review-status').textContent='Verifying exact manifest, hashes and GLB budgets…';updateHud(race.snapshot());
 const loaded=[],parsed=[],sourceBytes=[];const old=reviewAssets,oldTextureSharing=reviewTextureSharing;
 try{
  const {unzipSync}=await import('fflate');
  const archive=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:reviewEntryAllowed});
  const models=await validateReviewArchive(archive);
  const loader=new GLTFLoader();
  for(const tier of ['LOD0','LOD1','LOD2']){const bytes=models[tier],gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');parsed.push(gltf);sourceBytes.push(bytes);loaded.push(gltf.scene);}
  reviewTextureSharing=await shareHydroFleetTextures(parsed,sourceBytes);
  reviewAssets=loaded;reviewBusy=false;reset();disposeReviewFleet(old);
  $('review-status').textContent='Verified review fleet · player LOD0 · distance-based rival LODs · visual only.';
 }catch(e){
  const switched=reviewAssets!==old;reviewAssets=old;reviewTextureSharing=oldTextureSharing;reviewBusy=false;
  try{if(switched)reset();}finally{disposeReviewFleet(loaded);}
  $('review-status').textContent='Review ZIP rejected; previous fleet retained: '+String(e);
 }finally{
  reviewBusy=false;$('review-file').value='';updateHud(race.snapshot());
 }
}
function useOriginalFleet(){
 if(!canSwapFleet()||!reviewAssets)return;
 const old=reviewAssets;reviewAssets=null;reviewTextureSharing=null;reset();disposeReviewFleet(old);
 $('review-status').textContent='Existing hydroplane restored · production asset unchanged.';
}
function deviceReady(s){return !reviewBusy&&readyToRace()&&!preparationError&&!sceneryError&&!!scenery?.stats.bridge?.verified&&scenery.stats.trees?.instances===4183&&environment?.stats.normalMapLoaded&&!environment.stats.errors.length&&!!reviewAssets&&s.courseId==='detroit-map-candidate'&&s.session.clockMs===0&&s.session.state==='open'&&s.boats.length===6&&s.session.targetLaps===1&&!s.weekend&&$('wakes').checked&&$('wake-drill').checked&&$('auto').checked&&waterfront?.loaded.length===2&&!waterfront.errors.length;}
function recordDevice(){
 const s=race.snapshot();if(!deviceReady(s)||deviceProbe&&deviceProbe.phase!=='done')return;
 const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info'),gpu=String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)||'');
 deviceProbe=new HydrofestDeviceProbe({sourceSha:import.meta.env.VITE_HYDROFEST_SOURCE_SHA??null,userAgent:navigator.userAgent,renderer:gpu,software:!gpu||/swiftshader|llvmpipe|softpipe|software/i.test(gpu),viewport:{width:innerWidth,height:innerHeight},pixelRatio:devicePixelRatio,reviewFleet:true,course:s.courseId},s);
 $('setup-dialog').close();
 if(race.paused)toggle();updateHud(race.snapshot());
}
function saveDeviceReport(){
 if(!deviceProbe||deviceProbe.phase!=='done')return;
 const blob=new Blob([JSON.stringify(deviceProbe.report,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='hydrofest-device-report-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function bind(){
 document.addEventListener('hydrofest:setup-open',()=>{clearInputs();if(race&&!race.paused){deviceProbe?.cancel('Race settings opened during recording');race.setPaused(true);lastFrame=null;festivalAudio.silence();festivalAudio.cancelSpeech();updateHud(race.snapshot());}});
 $('device-record').onclick=recordDevice;$('device-report').onclick=saveDeviceReport;$('auto').onchange=()=>updateHud(race.snapshot());
 $('start').onclick=toggle;$('reset').onclick=reset;$('camera').onclick=changeView;
 $('review-load').onclick=()=>{if(canSwapFleet())$('review-file').click();};
 $('review-file').onchange=e=>{const file=e.target.files?.[0];if(file)void loadLocalReview(file);};
 $('review-original').onclick=useOriginalFleet;
 for(const id of ['course','laps','field','handling','event-mode','team','wakes','wake-drill'])$(id).onchange=reset;
 $('next-session').onclick=()=>{if(race instanceof HydrofestPreviewWeekend&&race.canNext){race.next();prepareSession();}};
 $('festival-sound').onclick=async()=>{const b=$('festival-sound');if(festivalAudio.enabled){festivalAudio.disable();b.textContent='Enable sound';return;}b.disabled=true;try{await festivalAudio.enable();if(document.hidden)festivalAudio.disable();b.textContent=festivalAudio.enabled?'Mute sound':'Enable sound';}catch(e){$('festival-status').textContent='Audio unavailable: '+String(e);}finally{b.disabled=false;}};
 $('festival-speech').disabled=!festivalAudio.speechAvailable;$('festival-speech').onchange=e=>festivalAudio.setSpeech(e.target.checked);
 const recognized=['KeyW','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowLeft','ArrowRight','Space','KeyV'];
 addEventListener('keydown',e=>{if(!recognized.includes(e.code)||e.target.closest?.('button,select,input,a'))return;e.preventDefault();if(e.code==='Space'&&!e.repeat)toggle();else if(e.code==='KeyV'&&!e.repeat)changeView();else keys.add(e.code);});
 addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',clearInputs);
 document.addEventListener('visibilitychange',()=>{clearInputs();if(document.hidden){deviceProbe?.cancel('Browser tab hidden');race?.setPaused(true);lastFrame=null;festivalAudio.silence();festivalAudio.cancelSpeech();}});
 addEventListener('pagehide',e=>{if(!e.persisted)festivalAudio.dispose();else festivalAudio.disable();});
 document.querySelectorAll('[data-key]').forEach(b=>{const key=b.dataset.key,up=()=>{keys.delete(key);delete b.dataset.held;};b.onpointerdown=e=>{if(!race||race.paused)return;e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(key);b.dataset.held='1';};b.onpointerup=b.onpointercancel=b.onlostpointercapture=b.onblur=up;b.onkeydown=e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();keys.add(key);b.dataset.held='1';}};b.onkeyup=e=>{if(e.code==='Space'||e.code==='Enter')up();};});
}
async function init(){
 if(!import.meta.env.DEV)throw new Error('This preview is intentionally development-only.');
 scene=new T.Scene();scene.fog=new T.Fog(0xb8ccd8,650,9000);
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;view.prepend(renderer.domElement);renderer.domElement.setAttribute('aria-label','Detroit Hydrofest 3D race');
 camera=new T.PerspectiveCamera(56,1,.2,10000);
 environment=createHydroEnvironment(scene,renderer,{reduced});await environment.ready;createSpray();wakeView=createHydroWakeView(scene);
 asset=(await new GLTFLoader().parseAsync(await loadHydroAssetBuffer('./belle/vehicles/hydroplane.glb'),'./belle/vehicles/')).scene;releaseHydroAssetBytes('./belle/vehicles/hydroplane.glb');
 try{const data=JSON.parse(new TextDecoder().decode(await loadHydroAssetBytes('./belle/map.json')));releaseHydroAssetBytes('./belle/map.json');const audit=auditDetroitCourse(data);if(!audit.passed)throw Error('Mapped corridor no longer meets clearance');detroitMap=data;detroitAudit=audit;$('course').querySelector('option[value="detroit-map-candidate"]').disabled=false;$('course').value='detroit-map-candidate';}catch(e){console.warn('Detroit map candidate disabled:',e);$('course').querySelector('option[value="detroit-map-candidate"]').textContent='Detroit map unavailable';}
 const resize=()=>{const w=Math.max(1,view.clientWidth),h=Math.max(1,view.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};new ResizeObserver(resize).observe(view);resize();
 reset();bind();$('reset').disabled=false;$('camera').disabled=false;$('festival-sound').disabled=false;
 if(new URLSearchParams(location.search).get('fleet')!=='original'){
  try{await loadLocalReview(new File([await loadHydroAssetBytes('./dev-assets/hydrofest/review-fleet.zip')],'review-fleet.zip',{type:'application/zip'}));}
  catch(error){$('review-status').textContent='Detailed fleet unavailable; existing hydroplane retained: '+String(error);}
 }else $('review-status').textContent='Existing hydroplane fleet · original asset comparison.';
 releaseHydroAssetBytes('./dev-assets/hydrofest/review-fleet.zip');
 initializing=false;void prepareScene();
 if(new URLSearchParams(location.search).get('hydrofestDiagnostics')==='1')Object.defineProperty(window,'__hydrofestPreviewDiagnostics',{value:()=>{const s=race.snapshot();return{courseId:s.courseId,clockMs:s.session.clockMs,state:s.session.state,paused:s.paused,reason:s.reason,player:s.player,boats:s.boats.map((b,i)=>({id:b.id,retired:b.retired,status:s.session.boats[i].status,pose:b.pose,lod:reviewLods[i]})),reviewFleet:!!reviewAssets,fleetTextureSharing:reviewTextureSharing,festival:festivalView?.counts??null,callout:callouts.current,render:{triangles:renderer.info.render.triangles,calls:renderer.info.render.calls},soundEnabled:festivalAudio.enabled,cameraMode,wake:s.wake,weekend:s.weekend??null,playerIndex:s.playerIndex,teams:s.boats.map((b,i)=>({...hydroTeam(b.id,$('team').value),boatId:b.id,decals:teamDecals[i]})),waterfront:waterfront?{loaded:waterfront.loaded,errors:waterfront.errors,facades:waterfront.facades}:null,waterfrontPending,scenery:scenery?{stats:scenery.stats,errors:scenery.errors}:null,sceneryPending,sceneryError,environment:environment?.stats??null,assets:getHydroAssetStats(),sceneReady:readyToRace(),preparationError};},writable:false,configurable:false});
 function frame(now){const dt=lastFrame===null?0:(now-lastFrame)/1000;lastFrame=now;const has=(...codes)=>codes.some(c=>keys.has(c));const input={throttle:has('KeyW','ArrowUp')?1:0,steer:Number(has('KeyD','ArrowRight'))-Number(has('KeyA','ArrowLeft')),trim:Number(has('KeyE'))-Number(has('KeyQ'))};const s=race.advance(dt,input,$('auto').checked);const simDt=Math.max(0,(s.session.clockMs-lastRaceClock)/1000);lastRaceClock=s.session.clockMs;updateSpray(s,simDt);draw(s,Math.min(dt,.1));deviceProbe?.frame(now,s);if(now>=nextHud){updateHud(s);nextHud=now+100;}requestAnimationFrame(frame);}
 requestAnimationFrame(frame);
}
init().catch(e=>{const error=$('error');error.hidden=false;error.textContent='Preview could not initialize: '+String(e);$('flag').textContent='PREVIEW UNAVAILABLE';$('message').textContent='Verify WebGL and the existing hydroplane GLB. No substitute model is shown.';});
