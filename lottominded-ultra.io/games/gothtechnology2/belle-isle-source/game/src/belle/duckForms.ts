import * as T from 'three';
import type {Tract} from './featherAtlas.ts';

export type DuckKind='drake'|'hen'|'pekin'|'duckling';
const tau=2*Math.PI,clamp=T.MathUtils.clamp,smooth=T.MathUtils.smoothstep;
type Station=[number,number,number,number];
const tiles:Record<Tract,[number,number,number]>={
 down:[.02,.02,1.2],wing:[.02,.52,2.48],mottle:[.52,.52,1.66],flank:[.52,.02,2.24],bare:[.241,.265,1.12]
};

/** Profile stations follow the keel from tail to breast and the neck up to
 * the crown. Feet, bill, eyes, folded coverts and tail share one indexed draw. */
export function duckForm(kind:DuckKind,standing:boolean){
 const drake=kind==='drake',hen=kind==='hen',chick=kind==='duckling',white=kind==='pekin';
 const wild=drake||hen;
 const pattern:number[]=[],xyz:number[]=[],uv:number[]=[],colors:number[]=[],joints:number[]=[],fx:number[]=[],indices:number[]=[];
 const tint=new T.Color(),dark=0x111414,ivory=0xfcf9ea,orange=chick?0xf9a441:0xe46b19;
 const down=chick?0xffc850:ivory;
 const add=(x:number,y:number,z:number,color:number,tract:Tract,u:number,v:number,light=1,wing=0,head=0,effect=0,fan=0)=>{
  const [a,b,gain]=tiles[tract];
  const k=xyz.length/3;
  pattern.push(x,y,z,effect);
  if(standing){
   // A longer upright neck for the white domestic duck, compact rounded
   // proportions and a proportionally larger cranium for the brood.
   if(chick){
    x*=1.13+head*.49;
    z=z*.87-.077*head;
    y=1.06*y-.041*head;
   }else{
    const rise=smooth(y,.115,.245);
    y+=rise*(white?.163:.060)+.16*z;
    z-=rise*(white?.033:.015);
   }
   y+=chick?.199:.261;
  }
  xyz.push(x,y,z);
  const span=tract==='bare'?0:.46;
  uv.push(a+clamp(u,0,1)*span,b+clamp(v,0,1)*span);
  tint.setHex(color).multiplyScalar(gain*light);colors.push(tint.r,tint.g,tint.b);
  joints.push(wing,head,fan,0);
  fx.push(effect);
  return k;
 };
 // Cross sections share the closing vertex. This keeps the normals continuous
 // across the crown and under the keel without a visible lighting seam.
 function rings(n:number,m:number,fn:(r:number,a:number,j:number)=>void,flip=false){
  const first=xyz.length/3;
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
   fn(i,tau*j/m,j);
   if(i===0)continue;
   const a=first+(i-1)*m+j,b=first+(i-1)*m+(j+1)%m;
   if(flip)indices.push(a,b,a+m,b,b+m,a+m);
   else indices.push(a,a+m,b,b,a+m,b+m);
  }
 }
 const dot=(x:number,y:number,z:number,w:number,h:number,d:number,c:number,head=1,effect=-1,n=8)=>{
  rings(6,n,(i,a)=>{
   const t=(i/5-.5)*Math.PI;
   add(x+w*Math.cos(t)*Math.sin(a),y+h*Math.sin(t),z+d*Math.cos(t)*Math.cos(a),
    c,'bare',0,0,1,0,head,effect);
  },true);
 };
 const body:Station[]=[
  [-.339,.092,.006,.005],[-.31,.084,.054,.027],[-.269,.068,.085,.053],
  [-.22,.047,.110,.082],[-.16,.035,.128,.106],[-.095,.032,.141,.122],
  [-.02,.027,.148,.132],[.051,.025,.149,.134],[.106,.024,.143,.133],
  [.135,.026,.138,.132],[.149,.027,.136,.131],[.162,.029,.133,.130],
  [.195,.032,.125,.126],[.232,.045,.106,.113],[.263,.056,.082,.091],
  [.283,.061,.055,.067],[.294,.066,.029,.044],[.3,.07,.001,.001]
 ];
 rings(body.length,22,(i,a)=>{
  const [z,c,w,h]=body[i],x=w*Math.sin(a),dy=Math.cos(a),y=c+h*dy;
  const tail=drake&&z<-.269+.025*dy;
  const color=chick||white?down:hen?0xf4d5a4:tail?(dy<-.24?ivory:0x191c1c):
    0xe4dfda;
  const skin:Tract='down';
  add(x,y,z,color,skin,.5+.46*Math.sin(a)*(.43+.38*Math.cos(3*z))+.15*z,
    .13+(z+.34)*1.00+dy*.16,
   (.69+.31*smooth(y,-.04,.10))*(drake?.93:1),0,0,drake?5:chick?3:hen?4:7);
 });
 // Broad at the keel, narrow at the nape. Double stations prevent the thin
 // white ring from bleeding into either the head or the chest.
 const neck:Station[]=[
  [.034,.169,.083,.083],[.091,.170,.094,.086],[.124,.179,.095,.081],
  [.146,.185,.089,.077],[.155,.19,.086,.077],[.159,.19,.085,.074],
  [.165,.19,.082,.071],[.169,.19,.08,.07],[.19,.188,.078,.072],
  [.212,.189,.078,.078],[.227,.203,.082,.093],[.246,.209,.086,.094],
  [.265,.208,.084,.096],[.283,.207,.081,.093],[.301,.205,.075,.087],
  [.317,.202,.065,.078],[.332,.195,.053,.062],[.342,.191,.037,.044],
  [.349,.191,.019,.022],[.351,.191,.0002,.0002]
 ];
 rings(neck.length,22,(i,a)=>{
  const [y,c,w,d]=neck[i],z=c+d*Math.cos(a),x=w*Math.sin(a);
  const head=smooth(y,.156,.229),stripe=y-.276-.063*(z-.22)+.004*Math.sin(81*z);
  let col=down,skin:Tract='down',effect=chick?3:white?7:0;
  if(drake){
   if(i<5){col=0x59322c;effect=2;}
   else if(i<=6){col=0xfffdf3;effect=2;}
   else {
    col=i>=15?0x030e19:i>=13?0x04201d:i<9?0x062016:0x004b28;
    if(z>.261&&Math.abs(stripe)<.02)col=0x102020;
    effect=1;
   }
  }else if(hen){
   if(i<5){col=0x967050;effect=6;}
   else{
    col=stripe>.036?0x4c392c:stripe>0?0xc1a67e:0xad8964;
    effect=6;
   }
  }
  const collarTilt=(i>2&&i<10)?.010*Math.cos(a):0;
  add(x,y+collarTilt,z,col,skin,.50+.48*Math.sin(a),i/(neck.length-1),
   .8+.2*smooth(y,.106,.30),0,head,effect);
 },true);
 // Spatulate bill with a raised culmen, dark nail and thin cutting edge.
 const beak:Station[]=[
  [.248,.230,.036,.025],[.271,.231,.048,.031],[.293,.228,.042,.027],
  [.321,.219,.037,.017],[.346,.212,.036,.012],[.375,.205,.038,.009],
  [.403,.201,.037,.007],[.422,.2,.03,.007],[.433,.20,.019,.006],
  [.437,.201,.009,.005],[.44,.201,.0006,.0005]
 ];
 rings(beak.length,14,(i,a)=>{
  const [z,y,w,h]=beak[i],dy=Math.cos(a),up=Math.max(0,dy);
  const bill=drake?0xf1bd13:hen?0xc76320:chick?0xfa903a:0xeb8515;
  const color=wild&&(i>=9||i===0||hen&&up>.7&&i<7)?dark:dy<-.19?(drake?0xa07815:0xa4521d):bill;
  add(w*Math.sin(a),y+h*(dy+.23*up**6),chick?.26+(z-.26)*.86:z,color,'bare',0,0,.78+.2*up,0,1,-.42);
 });
 for(const side of [-1,1]){
  const ex=side*(chick?.0740:.0765),ey=.276,ez=chick?.251:.241;
  dot(ex,ey,ez,.009,chick?.014:.010,chick?.014:.011,0x281810,1,-1,10);
  dot(ex+side*.0034,ey,ez+.0006,.0067,.0076,.008,0x070707);
  dot(ex+side*.0096,ey+.0035,ez+.003,.0014,.0017,.0018,0xe6f1fc);
  dot(side*.022,.231,.321,.0045,.0023,.009,0x362616,1,-.5,6);
  // Coverts taper into the back. The blue speculum is a narrow band in
  // the wing surface, bordered by black and two fine pale bars.
  const sections:Station[]=[
   [-.298,.132,.052,.002],[-.252,.127,.077,.024],[-.203,.122,.096,.037],
   [-.146,.116,.108,.053],[-.089,.111,.112,.062],[-.027,.109,.111,.062],
   [.036,.109,.101,.058],[.082,.109,.085,.043],[.121,.113,.05,.012]
  ];
  rings(sections.length,16,(i,a)=>{
   const [z,c,x,h]=sections[i];
   const u=Math.sin(a),v=Math.cos(a),depth=h*(u*.76-v*.45);
   const col=white||chick?down:hen?0xae8b67:0x9d9186;
   add(side*(x+depth),c+h*(v+.18*u),z,col,hen?'mottle':!wild?'down':'wing',.5+.46*v,(z+.30)/.42,
    .78+.22*(1+v)*.5,side,0,chick?3:white?7:0,.03);
  },side<0);
  // Long, overlapping tapered vanes, each rooted under the scapulars.
  for(let k=0;k<8;k++)for(let face=0;face<(standing?1:2);face++){
   const n=xyz.length/3;
   const primary=k<5,offset=k/7;
   for(let row=0;row<6;row++){
    const t=row/5,z=.053-.009*k-t*(.341-.009*k),rear=t*t;
    for(let j=0;j<3;j++){
     const q=j-1,taper=(1-.96*t**6);
     const y=.078+k*.0096+.033*rear+q*.011*taper;
     const width=.145-.102*rear-.003*k+.003*(1-q*q)*taper-.034*(1-t)**3;
     const band=wild&&k<2&&t>.35&&t<.82;
     const col=!wild?down:band?(j===0&&k===0||j===2&&k===1?ivory:0x243774):
      t>.78?0x3c352e:hen?0x87694c:primary?0x756e61:0xa6998c;
     add(side*width,y,z,col,'down',(k+.47+.44*q)/8,1-t,
      j===0?.74:1,side,0,chick?3:0,offset-.5+.053*q);
     if(row&&j){
      const a=n+(row-1)*3+j-1;
      // A primary is thin and visible from both sides during a wing beat.
      if((side>0)===(face===0))indices.push(a,a+3,a+1,a+1,a+3,a+4);
      else indices.push(a,a+1,a+3,a+1,a+4,a+3);
     }
    }
   }
  }
 }
 rings(6,12,(i,a)=>{
  const t=i/5;
  add(.073*Math.sin(a)*(.35+.64*t),.131-.052*t+.018*Math.cos(a),-.371+.147*t,
   wild?(i===0?ivory:drake?0x181819:0x594332):down,'wing',.5+.45*Math.sin(a),t);
 });
 if(drake)rings(7,6,(i,a)=>{
  const t=i/6;
  add(.011*Math.sin(a),.126+.046*Math.sin(t*2.16)+.006*Math.cos(a),-.303-.026*Math.sin(t*4.18),dark,'down',.5,t);
 });
 // Orange shanks and two low, swept webs per foot. Stow them immediately
 // beneath the keel while afloat. Release the feet just before touchdown.
 for(const side of [-1,1]){
  const leg=(x:number,y:number,z:number,col:number,light=1)=>{
   const j=add(0,0,0,col,'bare',0,0,light,0,0,-.24);
   xyz[j*3]=side*x;xyz[j*3+1]=standing?y:y*1.09-.179;xyz[j*3+2]=standing?z:z-.087;
   joints[j*4+3]=1;
   // Feet inherit the same rest coordinates as the rest of the bird. Only
   // the swimming geometry has negative shank heights in this channel.
   if(!standing){
    pattern[j*4]=side*x;pattern[j*4+1]=xyz[j*3+1]-.035;pattern[j*4+2]=xyz[j*3+2];
   }
  };
  rings(5,8,(i,a)=>{
   const t=i/4,r=.014+.003*Math.cos(2*tau*t);
   leg(.079+r*Math.sin(a),.014+.177*t,.002-.046*Math.sin(Math.PI*t)+r*Math.cos(a),orange,.9+.1*t);
  },side>0);
  // Closed top and underside around a shallow wedge, with three toe ridges.
  rings(5,16,(i,a)=>{
   const t=i/4,dx=Math.sin(a),dy=Math.cos(a),web=.017+.049*t;
   const toes=.021*Math.cos(2.07*Math.PI*dx);
   leg(.079+dx*web+.014*t,.012-.005*t+dy*(.011-.005*t),
    -.021+t*(.146+toes-.016*dx*dx),orange,.82+.16*dy+.08*Math.cos(tau*dx));
  },side<0);
 }
 const g=new T.BufferGeometry();
 g.setIndex(indices);
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('articulation',new T.Float32BufferAttribute(joints,4));
 g.setAttribute('featherZone',new T.Float32BufferAttribute(fx,1));
 g.userData.duckSize=standing?(chick?.404:.83):1;
 if(standing)g.scale(g.userData.duckSize,g.userData.duckSize,g.userData.duckSize);
 if(!standing)g.translate(0,-.035,0);
 g.computeVertexNormals();
 // Continue the contour of the chest onto the throat. This also keeps the
 // small seam between the two overlapping patches out of the specular lobe.
 const normal=g.attributes.normal,shading=new T.Vector3(),surface=new T.Vector3();
 for(let i=0;i<normal.count;i++){
  const x=pattern[i*4],y=pattern[i*4+1],z=pattern[i*4+2];
  if(z<.118||y<.042||y>.153||fx[i]<0||joints[i*4])continue;
  const a=smooth(y,.04,.09)*(1-smooth(y,.123,.154))*smooth(z,.118,.157);
  shading.set(x*1.4,(y-.040)*1.21,z-.167).normalize();
  shading.lerp(surface.fromBufferAttribute(normal,i),1-a).normalize();
  normal.setXYZ(i,shading.x,shading.y,shading.z);
 }
 if(chick)downTufts(g);
 // Keep the original feather coordinates through posture and morph changes.
 for(let k=pattern.length/4;k<g.attributes.position.count;k++)pattern.push(
  g.attributes.position.getX(k),g.attributes.position.getY(k),g.attributes.position.getZ(k),3);
 g.setAttribute('featherZone',new T.Float32BufferAttribute(pattern,4));
 g.computeBoundingSphere();
 return g;
}

/** View-dependent green structural colour, down/fine contour breakup and
 * smaller roughness on eye and bill. Reuse the existing feather sampler. */
export function plumageFinish(m:T.MeshStandardMaterial,paddle={value:0}){
 m.onBeforeCompile=shader=>{
  shader.uniforms.paddlePhase=paddle;
  shader.vertexShader='uniform float paddlePhase; attribute vec4 featherZone; varying vec4 vPlume;\n'+
   shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vPlume=featherZone;`).replace('#include <morphtarget_vertex>',`#include <morphtarget_vertex>
    #if defined(USE_MORPHTARGETS) && MORPHTARGETS_COUNT >= 2
     if(featherZone.w<-.2&&featherZone.w>-.3&&featherZone.y<0.){
      // Counter-stroke at the ankle. Fold the web on recovery, and let the
      // flight morph fully own both feet as soon as the wings are spread.
      float afloat=1.-clamp(morphTargetInfluences[0]+morphTargetInfluences[1],0.,1.);
      float ankle=smoothstep(.055,.194,-featherZone.y)*afloat;
      float phase=paddlePhase+modelMatrix[3].x*.28+modelMatrix[3].z*.19;
      float sweep=sign(featherZone.x)*sin(phase);
      float lift=max(0.,sign(featherZone.x)*cos(phase));
      transformed.z+=ankle*(.055*sweep-.022);
      transformed.y+=ankle*lift*(.027+.17*(featherZone.z+.09));
     }
    #endif`);
  shader.fragmentShader='varying vec4 vPlume;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    float zone=vPlume.w;
    // These derivatives must be computed before branching on the markings.
    // Feather edges fade to their mean when the lens cannot resolve them.
    vec3 plumeDx=dFdx(vPlume.xyz), plumeDy=dFdy(vPlume.xyz);
    float pixelWidth=max(length(plumeDx),length(plumeDy));
    float fine=1.-smoothstep(.00036,.0035,pixelWidth);
    if(zone<0.0)roughnessFactor=mix(.64,.18,clamp(-zone,0.,1.));
    #ifdef USE_MAP
    if(zone>.01){
     vec3 p=vPlume.xyz;
     vec2 st=vec2(p.z+abs(p.x)*.69, p.y+.16*p.z);
     vec2 micro=.02+.46*abs(fract(st*vec2(5.2,6.9)+.14)*2.-1.);
     float fibers=texture2D(map,micro+vec2(.5,0.)).r;
     float ndv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
     float fleck=(fibers-.40)*fine;
     vec3 sight=normalize(vViewPosition);
     if(zone<1.5&&diffuseColor.g>diffuseColor.r*1.15){
      float shine=smoothstep(.32,.98,dot(normal,normalize(sight+vec3(.34,.046,0.))));
      float mask=pow(shine,1.62)*smoothstep(.14,.205,p.y)*(1.-.84*smoothstep(.27,.35,p.y));
      vec3 glint=mix(vec3(.001,.005,.013),vec3(.001,.301,.103),mask);
      diffuseColor.rgb=diffuseColor.rgb*(.095+mask*.24)+glint*(.042+1.51*fibers+.38*fleck);
      roughnessFactor=clamp(.71-.23*mask-.27*fleck,.3,.87);
      float rim=(1.-ndv)*(1.-ndv);
      diffuseColor.rgb+=vec3(.003,.016,.052)*rim*smoothstep(.155,.27,p.y);
      float eyeStripe=1.-smoothstep(.001,.016,abs(p.y-.276-.064*(p.z-.236)+.005*(fibers-.5)));
      diffuseColor.rgb*=1.-.81*eyeStripe*smoothstep(.15,.24,p.z);
      diffuseColor.rgb*=.72+.28*smoothstep(.02,.68,ndv);
     }else if(zone<2.5){
      diffuseColor.rgb*=.56+.78*fibers+.14*fleck;
     }else if(zone<3.5){
      diffuseColor.rgb*=.72+.56*fibers+.27*fleck;
      diffuseColor.rgb+=vec3(.43,.22,.038)*pow(1.-ndv,3.);
     }else if(zone<4.5){
      vec2 uv=vec2(.53,.53)+.44*abs(2.*fract(vec2(p.z-.34*p.y,.86*p.y+.21*p.z+abs(p.x)*.29)*1.71+.12)-1.);
      vec3 scale=texture2D(map,uv).rgb;
      diffuseColor.rgb*=mix(vec3(.58+.27*fibers),scale*2.13,.79);
     }else if(zone<5.5){
      // Paint the bib in rest space, not on triangle boundaries. Follow
      // the keel round both sides and feather out the white flank beneath.
      float front=p.z+.25*(p.y-.027)-.162+.022*fleck;
      float bib=smoothstep(-.006-pixelWidth,.006+pixelWidth,front);
      float breastBand=.93+.32*fibers;
      vec3 chest=vec3(.063,.017,.014)*breastBand;
      // The flank panel of the atlas contains the fine wavy bars of a drake.
      vec2 bars=vec2(.525,.025)+.45*abs(2.*fract(vec2(st.x*1.87,st.y*2.92)+.35)-1.);
      vec3 ash=texture2D(map,bars).rgb;
      float lightSide=smoothstep(-.26,-.20,p.z);
      diffuseColor.rgb*=mix(vec3(.89),vec3(.55)+1.11*ash,lightSide);
      diffuseColor.rgb=mix(diffuseColor.rgb,chest,bib);
      roughnessFactor=clamp(.79-.21*fleck,.5,.94);
     }else if(zone<6.5){
      float path=abs(p.y-.276-.11*(p.z-.235)+.006*(fibers-.4));
      diffuseColor.rgb*=(.33+1.09*fibers)*(.2+.8*smoothstep(.001,.01,path));
     }else{
      diffuseColor.rgb*=.72+.58*fibers+.14*fleck;
      diffuseColor.rgb+=vec3(.14,.12,.073)*pow(1.-ndv,3.);
     }
    }
    #endif
   `);
 };
 m.customProgramCacheKey=()=>'island-plumage-v4';
 return m;
}
// Short down along the chick silhouette. Sample by triangle area, never place
// fibres on a bill or eye. Slight downward cant keeps the tips in natural clumps.
function downTufts(g:T.BufferGeometry){
 const p=g.attributes.position,fx=g.attributes.featherZone;
 const faces=g.index!.array;
 const verts:number[]=[],norms:number[]=[],tones:number[]=[],uv:number[]=[],zones:number[]=[],mask:number[]=[];
 const v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3(),dir=new T.Vector3(),tip=new T.Vector3();
 let seed=211;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const idx=Array.from(faces);
 for(let i=0;i<faces.length;i+=3){
  const j=faces[i],k=faces[i+1],l=faces[i+2];
  if(fx.getX(j)!==3||fx.getX(k)!==3||fx.getX(l)!==3)continue;
  a.fromBufferAttribute(p,j);b.fromBufferAttribute(p,k).sub(a);c.fromBufferAttribute(p,l).sub(a);
  n.crossVectors(b,c);
  const count=Math.floor(n.length()*8400+rand());n.normalize();
  for(let m=0;m<count;m++){
   const t=Math.sqrt(rand()),q=rand();
   v.copy(a).addScaledVector(b,t*(1-q)).addScaledVector(c,t*q).addScaledVector(n,-.00018);
   dir.set(rand()-.5,rand()-.5,rand()-.5).cross(n).normalize();
   tip.copy(v).addScaledVector(n,.0016+.0029*rand());tip.y-=.0014;tip.z-=.0019;
   const w=.00028+.00045*rand(),base=p.count+verts.length/3;
   for(const sign of [-1,1,0]){
    const point=sign?v:tip;
    verts.push(point.x+dir.x*w*sign,point.y+dir.y*w*sign,point.z+dir.z*w*sign);
    norms.push(n.x,n.y,n.z);tones.push(1.13,sign?.66:.86,.18);
    uv.push(.241,.265);zones.push(3);mask.push(0,g.attributes.articulation.getY(j),0,0);
   }
   idx.push(base,base+1,base+2);
  }
 }
 for(const [key,values] of Object.entries({position:verts,normal:norms,color:tones,uv,featherZone:zones,articulation:mask})){
  const attribute=g.attributes[key];
  const data=new Float32Array(attribute.array.length+values.length);
  data.set(attribute.array);data.set(values,attribute.array.length);
  g.setAttribute(key,new T.BufferAttribute(data,attribute.itemSize));
 }
 g.setIndex(idx);
}
