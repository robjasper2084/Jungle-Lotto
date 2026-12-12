import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

let template;
export function loadChryslerCabin(){
  return template??=new GLTFLoader().loadAsync(new URL('./vehicles/chrysler-cabin.glb',import.meta.url).href)
    .then(asset=>asset.scene).catch(error=>{template=undefined;throw error});
}

// Keep the traffic batch intact. Player parts share the same vertices, with
// independent index views for the door and transparent glazing.
export function partitionChrysler(geometry,ranges){
  const source=geometry.index.array;
  return ranges.map(runs=>{
    const index=new Uint32Array(runs.reduce((n,[,count])=>n+count,0));
    let offset=0;
    for(const [start,count] of runs){
      index.set(source.subarray(start,start+count),offset);
      offset+=count;
    }
    const part=new T.BufferGeometry();
    for(const [name,attr] of Object.entries(geometry.attributes))part.setAttribute(name,attr);
    return part.setIndex(new T.BufferAttribute(index,1));
  });
}

const detroit=new Intl.DateTimeFormat('en-US',{timeZone:'America/Detroit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const ivory='#e5ebdf', charcoal='#10151b', aqua='#8df1ef';
const circle=(c,x,y,r,fill)=>{
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();
};
function line(c,x,y,X,Y,w,color){
  c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function text(c,str,x,y,size,color){
  c.font='600 '+size+'px Arial';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(str,x,y);
}
function dial(c,x,y,r,max,label,backlight){
  circle(c,x,y,r+5,'#707a7d');circle(c,x,y,r+2,'#161d25');
  const enamel=c.createRadialGradient(x,y,0,x,y,r);
  enamel.addColorStop(0,backlight?'#ddfffa':'#f2f0df');
  enamel.addColorStop(.86,backlight?'#9debe5':'#dddccf');
  enamel.addColorStop(1,backlight?'#42a7ae':'#9c9d93');
  circle(c,x,y,r,enamel);
  const divisions=max===140?70:max===8?40:8;
  for(let j=0;j<=divisions;j++){
    const angle=(.75+1.5*j/divisions)*Math.PI,dx=Math.cos(angle),dy=Math.sin(angle);
    const major=j%(max===140?10:max===8?5:4)===0;
    line(c,x+dx*r*.95,y+dy*r*.95,x+dx*r*(major?.78:.87),y+dy*r*(major?.78:.87),major?3:1.5,
      max===8&&j>29?'#be2824':charcoal);
    if(major&&max>1)text(c,''+Math.round(j*max/divisions),x+dx*r*.635,y+dy*r*.635,17,charcoal);
  }
  text(c,label,x,y+r*.44,max>1?13:15,charcoal);
}

function instruments(parent){
  const own=[];
  function screen(name,w,h,width,height,x,y,z){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
    map.generateMipmaps=false;map.minFilter=T.LinearFilter;
    const mat=new T.MeshBasicMaterial({map,toneMapped:false,transparent:true,depthWrite:false});
    const geo=new T.PlaneGeometry(width,height);
    const mesh=new T.Mesh(geo,mat);mesh.name=name;mesh.position.set(x,y,z);mesh.rotation.y=Math.PI;
    mesh.renderOrder=2;parent.add(mesh);own.push(geo,map,mat);
    return {map,c:canvas.getContext('2d')};
  }
  const cluster=screen('300C instruments',800,296,.384,.142,.39,.937,.599);
  const clock=screen('Detroit analog clock',192,192,.075,.075,0,.93,.516);
  const radio=screen('300C center display',384,256,.202,.136,0,.742,.553);
  const needles=new T.BufferGeometry(),positions=new T.BufferAttribute(new Float32Array(4*3*3),3);
  needles.setAttribute('position',positions.setUsage(T.DynamicDrawUsage));
  const paint=new T.MeshBasicMaterial({side:T.DoubleSide,color:0xab301a,toneMapped:false});
  const hands=new T.Mesh(needles,paint);hands.name='300C needles';hands.position.set(.39,.957,.597);
  hands.frustumCulled=false;hands.renderOrder=3;hands.material.transparent=true;parent.add(hands);own.push(paint,needles);
  function pointer(i,x,y,r,t){
    const a=(.75+1.5*T.MathUtils.clamp(t,0,1))*Math.PI,dx=Math.cos(a),dy=Math.sin(a);
    const set=(j,u,v)=>positions.setXYZ(i*3+j,(400-u)*.384/800,(148-v)*.142/296,0);
    set(0,x+dx*r,y+dy*r);set(1,x-9*dx-5*dy,y-9*dy+5*dx);set(2,x-9*dx+5*dy,y-9*dy-5*dx);
  }
  // Neither fuel nor temperature is simulated. These two auxiliary dials
  // indicate throttle and brake input instead of inventing vehicle telemetry.
  let previous='',lastMinute=-1,previousSpeed=-1,previousRpm=-1,previousBrake,previousThrottle,lastRadio;
  return {
    update(mph,rpm,gear,signal,brake,night,gas,broadcast){
      const key=gear+','+signal+','+brake+','+night;
      if(key!==previous){
        previous=key;
        const c=cluster.c;c.fillStyle='#0d1218';c.fillRect(0,0,800,296);
        dial(c,232,139,113,140,'MPH',night);dial(c,568,139,113,8,'RPM × 1000',night);
        dial(c,62,189,51,1,'GAS',night);dial(c,738,189,51,1,'BRK',night);
        for(const [x,y] of [[232,139],[568,139],[62,189],[738,189]])circle(c,x,y,8,charcoal);
        for(const [i,g] of [...'PRND'].entries())text(c,g,367+22*i,172,20,g===gear?aqua:'#63717a');
        text(c,'300 C',400,125,17,ivory);
        if(signal>0)text(c,'◀',367,73,28,'#60ff92');
        if(signal<0||signal>1)text(c,'▶',433,73,28,'#60ff92');
        if(brake)text(c,'BRAKE',400,207,15,'#ff7653');
        cluster.map.needsUpdate=true;
      }
      if(mph!==previousSpeed||rpm!==previousRpm||brake!==previousBrake||gas!==previousThrottle){
        pointer(0,232,139,100,mph/140);pointer(1,568,139,100,rpm/8000);
        pointer(2,62,189,42,gas);pointer(3,738,189,42,brake?1:0);
        positions.needsUpdate=true;previousSpeed=mph;previousRpm=rpm;previousBrake=brake;previousThrottle=gas;
      }
      const minute=Math.floor(Date.now()/60000);
      if(minute===lastMinute&&broadcast===lastRadio)return;
      lastRadio=broadcast;
      lastMinute=minute;
      const time=detroit.format(new Date(minute*60000)),[h,m]=time.split(':').map(Number);
      const c=clock.c;circle(c,96,96,95,ivory);
      for(let j=0;j<12;j++){
        const dx=Math.sin(j*Math.PI/6),dy=-Math.cos(j*Math.PI/6);
        line(c,96+dx*74,96+dy*74,96+dx*89,96+dy*89,5,charcoal);
      }
      for(const [t,r,w] of [[h/12+m/720,47,9],[m/60,73,5]]){
        line(c,96,96,96+Math.sin(2*Math.PI*t)*r,96-Math.cos(2*Math.PI*t)*r,w,charcoal);
      }
      circle(c,96,96,8,'#8a5430');clock.map.needsUpdate=true;
      const d=radio.c,gradient=d.createLinearGradient(0,0,0,256);
      gradient.addColorStop(0,'#23578d');gradient.addColorStop(1,'#061535');
      d.fillStyle=gradient;d.fillRect(0,0,384,256);
      text(d,'DETROIT',77,30,22,'#d6edff');text(d,time,309,30,22,'#d6edff');
      line(d,16,52,368,52,2,'#709ec7');
      text(d,broadcast?.station.call??'BELLE ISLE',192,108,44,'#e2f2ff');
      text(d,broadcast?broadcast.station.frequency+' · '+broadcast.state:'M I C H I G A N',192,152,22,aqua);
      if(broadcast)text(d,broadcast.identity.slice(0,27),192,181,17,ivory);
      line(d,16,203,368,203,2,'#709ec7');text(d,'C H R Y S L E R',192,230,18,'#acc7df');
      radio.map.needsUpdate=true;
    },
    dispose(){for(const item of own)item.dispose()}
  };
}

export function chryslerCabin(scene,hinge,glassParts){
  const root=scene.clone(true),wheel=root.getObjectByName('WheelRim'),liner=root.getObjectByName('DriverTrim');
  const lever=root.getObjectByName('Selector');
  const trim=new T.MeshStandardMaterial({vertexColors:true,roughness:.56,metalness:.13,side:T.DoubleSide});
  root.traverse(o=>{if(o.isMesh)o.material=trim});
  wheel.position.set(.39,.924,.344);wheel.rotation.x=.23;
  hinge.add(liner);liner.position.copy(hinge.position).negate();
  const windowMat=new T.MeshStandardMaterial({color:0x4a6273,metalness:.19,roughness:.15,transparent:true,opacity:.42,side:T.DoubleSide,depthWrite:false});
  const glass=glassParts.map((geometry,i)=>{
    const pane=new T.Mesh(geometry,windowMat);pane.name=i?'DriverGlass':'CabinGlass';
    (i?hinge:root).add(pane);
    if(i)pane.position.copy(hinge.position).negate();
    return pane;
  });
  let panel,inside=false,rpm=0;
  return {
    root,
    interior(on){
      if(on===inside)return;
      inside=on;
      for(const pane of glass)pane.visible=!inside;
      if(inside&&!panel)panel=instruments(root);
    },
    update(p,dt,gear,lamps,motion,reduced){
      wheel.rotation.z=-(p.steering??0)*7;
      const response=reduced||dt<=0?1:1-Math.exp(-dt*15);
      const target=({P:.34,R:.284,N:.23,D:.18})[gear]??.18;
      lever.position.z+=response*(target-lever.position.z);
      if(!inside)return;
      const mph=Math.abs(p.speed)*2.23694,gas=p.throttle??0;
      // The controller has no engine simulation. Estimate revs from speed
      // and throttle, including the drop after each automatic upshift.
      const ratio=mph<16?130:mph<34?86:mph<55?62:44;
      rpm+=response*((p.engine===false?0:Math.min(6800,720+mph*ratio+gas*1630))-rpm);
      panel.update(mph,rpm,gear,motion.z<.5?lamps.x:0,lamps.y>0,motion.w>.28,gas,this.broadcast);
    },
    dispose(){panel?.dispose();trim.dispose();windowMat.dispose()}
  };
}
