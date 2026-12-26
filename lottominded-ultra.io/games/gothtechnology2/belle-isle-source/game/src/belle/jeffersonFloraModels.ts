import * as T from 'three';

/** Original authored summer plant geometry, informed by the native species'
 * identifying forms. These are game models, not scans or surveyed specimens.
 * Each model is one opaque, vertex-coloured batch, shared by its instances.
 */
export const JEFFERSON_FLORA_SPECIES = [
 'cottonwood', 'sycamore', 'gray-dogwood', 'ninebark', 'wild-bergamot', 'black-eyed-susan',
] as const;
export type JeffersonFloraSpecies = typeof JEFFERSON_FLORA_SPECIES[number];
export type JeffersonFloraDetail = 'near'|'far';
export type JeffersonFloraPart = 0|1|2;

export interface JeffersonFloraSpec {
 kind:'tree'|'shrub'|'flower';
 scientificName:string;
 heightMeters:number;
 crownRadiusMeters:number;
 basalRadiusMeters:number;
 leafShape:string;
}

/** Nominal art dimensions, not claims about any individual real-world plant.
 * Use the returned measured geometry bounds for final clearance checks. */
export const JEFFERSON_FLORA_SPECS:Readonly<Record<JeffersonFloraSpecies,JeffersonFloraSpec>> = {
 cottonwood:{kind:'tree',scientificName:'Populus deltoides',heightMeters:15.2,crownRadiusMeters:5.2,basalRadiusMeters:.43,leafShape:'triangular-toothed'},
 sycamore:{kind:'tree',scientificName:'Platanus occidentalis',heightMeters:16.4,crownRadiusMeters:5.6,basalRadiusMeters:.48,leafShape:'broad-palmate-five-lobed'},
 'gray-dogwood':{kind:'shrub',scientificName:'Cornus racemosa',heightMeters:2.35,crownRadiusMeters:1.72,basalRadiusMeters:.38,leafShape:'opposite-pointed-ovate'},
 ninebark:{kind:'shrub',scientificName:'Physocarpus opulifolius',heightMeters:2.55,crownRadiusMeters:1.86,basalRadiusMeters:.40,leafShape:'rounded-three-lobed'},
 'wild-bergamot':{kind:'flower',scientificName:'Monarda fistulosa',heightMeters:1.12,crownRadiusMeters:.44,basalRadiusMeters:.20,leafShape:'opposite-lanceolate'},
 'black-eyed-susan':{kind:'flower',scientificName:'Rudbeckia hirta',heightMeters:.91,crownRadiusMeters:.40,basalRadiusMeters:.18,leafShape:'alternate-lanceolate'},
};

export interface JeffersonFloraModel {
 species:JeffersonFloraSpecies;
 detail:JeffersonFloraDetail;
 geometry:T.BufferGeometry;
 material:T.MeshStandardMaterial;
 bounds:{minY:number;maxY:number;heightMeters:number;radiusMeters:number;basalRadiusMeters:number};
 triangleCount:number;
 leafCount:number;
 flowerCount:number;
}

type Outline = readonly (readonly [number,number])[];
const TAU=Math.PI*2;
const LEAF_OUTLINES:Readonly<Record<JeffersonFloraSpecies,Outline>> = {
 cottonwood:[[0,0],[-.43,.12],[-.50,.28],[-.34,.45],[-.22,.67],[0,1],[.22,.67],[.34,.45],[.50,.28],[.43,.12]],
 sycamore:[[0,0],[-.29,.12],[-.64,.37],[-.27,.45],[-.45,.76],[-.14,.65],[0,1],[.14,.65],[.45,.76],[.27,.45],[.64,.37],[.29,.12]],
 'gray-dogwood':[[0,0],[-.26,.15],[-.36,.39],[-.26,.68],[0,1],[.26,.68],[.36,.39],[.26,.15]],
 ninebark:[[0,0],[-.30,.12],[-.50,.40],[-.38,.58],[-.19,.48],[0,1],[.19,.48],[.38,.58],[.50,.40],[.30,.12]],
 'wild-bergamot':[[0,0],[-.18,.21],[-.23,.42],[-.14,.71],[0,1],[.14,.71],[.23,.42],[.18,.21]],
 'black-eyed-susan':[[0,0],[-.12,.20],[-.17,.44],[-.11,.73],[0,1],[.11,.73],[.17,.44],[.12,.20]],
};

function generator(seed:number){return()=>{seed=Math.imul(seed,1664525)+1013904223|0;return(seed>>>0)/4294967296;};}
function tint(hex:number,shade=1){return new T.Color(hex).multiplyScalar(shade);}

/** The builder writes face normals for folded blades and smooth radial normals
 * for woody tubes. No transparent cards, textures or per-leaf runtime objects. */
class PlantBuilder {
 readonly positions:number[]=[];
 readonly normals:number[]=[];
 readonly colors:number[]=[];
 readonly parts:number[]=[];
 leafCount=0;
 flowerCount=0;
 triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3,color:T.Color,part:JeffersonFloraPart,normals?:readonly T.Vector3[]){
  const face=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a));
  if(face.lengthSq()<1e-20)throw new Error('Degenerate Jefferson flora triangle');
  face.normalize();
  for(const [i,p] of [a,b,c].entries()){
   this.positions.push(p.x,p.y,p.z);
   const n=normals?.[i]??face;
   this.normals.push(n.x,n.y,n.z);this.colors.push(color.r,color.g,color.b);this.parts.push(part);
  }
 }
 tube(points:T.Vector3[],radii:number[],sides:number,palette:readonly number[],seed=0,part:JeffersonFloraPart=0){
  const rings:{p:T.Vector3[];n:T.Vector3[]}[]=[];
  for(let k=0;k<points.length;k++){
   const t=points[Math.min(points.length-1,k+1)].clone().sub(points[Math.max(0,k-1)]).normalize();
   const ref=Math.abs(t.y)>.92?new T.Vector3(1,0,0):new T.Vector3(0,1,0);
   const u=new T.Vector3().crossVectors(t,ref).normalize(),v=new T.Vector3().crossVectors(t,u).normalize();
   const ring:{p:T.Vector3[];n:T.Vector3[]}={p:[],n:[]};
   for(let j=0;j<sides;j++){
    const angle=TAU*j/sides,n=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
    ring.n.push(n);ring.p.push(points[k].clone().addScaledVector(n,radii[k]));
   }
   rings.push(ring);
  }
  for(let k=0;k<rings.length-1;k++)for(let j=0;j<sides;j++){
   const next=(j+1)%sides,a=rings[k],b=rings[k+1];
   // Ring/side patches produce the sycamore's pale mottling without a texture.
   const color=tint(palette[((k*7+j*3+seed)^(j+seed*11))%palette.length],.91+(j%3)*.045);
   this.triangle(a.p[j],a.p[next],b.p[j],color,part,[a.n[j],a.n[next],b.n[j]]);
   this.triangle(a.p[next],b.p[next],b.p[j],color,part,[a.n[next],b.n[next],b.n[j]]);
  }
  for(const end of [0,rings.length-1])for(let j=0;j<sides;j++){
   const ring=rings[end],next=(j+1)%sides,color=tint(palette[(seed+j)%palette.length]);
   if(end===0)this.triangle(points[end],ring.p[next],ring.p[j],color,part);
   else this.triangle(points[end],ring.p[j],ring.p[next],color,part);
  }
 }
 leaf(species:JeffersonFloraSpecies,position:T.Vector3,length:number,rotation:T.Quaternion,shade:number,detail:JeffersonFloraDetail){
  const full=LEAF_OUTLINES[species];
  // Both LODs keep every leaf anchor, rotation and length. Far blades retain
  // the root, tip and widest points instead of replacing whole crowns by blobs.
  let outline:Outline=full;
  if(detail==='far'){
   const widest=full.reduce((best,p)=>p[0]<best[0]?p:best,full[0]);
   outline=[[0,0],widest,[0,1],[-widest[0],widest[1]]];
  }
  const hue=species==='cottonwood'?0x698b3e:species==='sycamore'?0x5f7d35:species==='gray-dogwood'?0x526f37:species==='ninebark'?0x64813c:0x607b3d;
  const transform=(x:number,y:number,z:number)=>new T.Vector3(x,y,z).applyQuaternion(rotation).add(position);
  const middle=transform(0,length*.045,length*.45);
  // A shallow fold along the central vein catches directional light.
  const edge=(v:readonly[number,number])=>transform(v[0]*length,-Math.abs(v[0])*length*.10,v[1]*length);
  if(detail==='far'){
   this.triangle(edge(outline[0]),edge(outline[1]),edge(outline[2]),tint(hue,shade*.96),1);
   this.triangle(edge(outline[0]),edge(outline[2]),edge(outline[3]),tint(hue,shade*1.04),1);
  }else for(let j=0;j<outline.length;j++){
   const p=outline[j],q=outline[(j+1)%outline.length];
   this.triangle(middle,edge(p),edge(q),tint(hue,shade*(j<outline.length/2?.96:1.04)),1);
  }
  if(detail==='near'){
   // The midrib belongs to the blade and follows its seasonal visibility.
   const root=transform(0,.001,0),tip=transform(0,length*.046,length*.84);
   const left=transform(-length*.009,length*.048,length*.44),right=transform(length*.009,length*.048,length*.44);
   this.triangle(root,left,tip,tint(0x829651,shade),1);this.triangle(root,tip,right,tint(0x829651,shade),1);
  }
  this.leafCount++;
 }
 finish(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
  g.setAttribute('ecologyPart',new T.Float32BufferAttribute(this.parts,1));
  g.computeBoundingBox();
  // Tilted basal rings otherwise extend a few millimetres below their origin.
  // Ground the complete authored model once; no runtime per-instance repair.
  g.translate(0,-g.boundingBox!.min.y,0);
  g.computeBoundingBox();g.computeBoundingSphere();return g;
 }
}

function curvedBranch(start:T.Vector3,end:T.Vector3,bend:number,segments:number){
 const points:T.Vector3[]=[];
 for(let i=0;i<=segments;i++){
  const t=i/segments,p=start.clone().lerp(end,t);p.y+=Math.sin(t*Math.PI)*bend;points.push(p);
 }
 return points;
}

function tree(builder:PlantBuilder,species:'cottonwood'|'sycamore',detail:JeffersonFloraDetail,compact:boolean){
 const spec=JEFFERSON_FLORA_SPECS[species],random=generator(species==='cottonwood'?92117:92339);
 const h=spec.heightMeters,near=detail==='near',sycamore=species==='sycamore';
 const bark=sycamore?[0xc8c9ae,0xe1dfc4,0x8e9580,0xb6b39a,0xd7d5bd,0x707d69]:[0x6f7064,0x898777,0x5d6258,0x979280];
 const trunk:T.Vector3[]=[],radii:number[]=[];
 for(let i=0;i<=8;i++){
  const t=i/8;trunk.push(new T.Vector3(Math.sin(t*2.8)*.20,h*.79*t,Math.sin(t*5.1)*.14));
  radii.push(spec.basalRadiusMeters*(1-t*.91));
 }
 builder.tube(trunk,radii,near?10:6,bark,3);
 const centers:T.Vector3[]=[];
 // Repeated scaffold levels, unequal azimuths and uneven crown lobes keep the
 // crown leafy and thick while retaining visible species-specific branching.
 for(let i=0;i<15;i++){
  const angle=i*2.399963+(random()-.5)*.36,t=i/14;
  const spread=spec.crownRadiusMeters*(.65+random()*.26)*(1-Math.max(0,t-.72)*1.1);
  const center=new T.Vector3(Math.cos(angle)*spread,h*(.48+t*.43)+(random()-.5)*.7,Math.sin(angle)*spread);
  const start=new T.Vector3(.08,h*(.23+t*.45),0);
  const path=curvedBranch(start,center,sycamore?.75:.42,4);
  builder.tube(path,[.15,.12,.08,.047,.014],near?7:4,bark,i+7);
  centers.push(center);
  for(let j=0;j<2;j++){
   const a=angle+(j===0?-.74:.78),end=center.clone().add(new T.Vector3(Math.cos(a)*(.7+random()*.65),.25+random()*.8,Math.sin(a)*(.7+random()*.65)));
   if(!compact)builder.tube(curvedBranch(path[2],end,.25,3),[.047,.030,.014,.004],near?5:3,bark,i*3+j);
  }
 }
 centers.push(new T.Vector3(.2,h*.91,-.1));
 const count=sycamore?1440:1728;
 for(let i=0;i<count;i++){
  const center=centers[i%centers.length],angle=random()*TAU,v=random()*2-1;
  const radial=Math.pow(random(),.43)*(sycamore?1.64:1.52),horizontal=Math.sqrt(1-v*v);
  const p=center.clone().add(new T.Vector3(Math.cos(angle)*horizontal*radial,v*radial*.83,Math.sin(angle)*horizontal*radial));
  const size=(sycamore?.37:.32)+random()*(sycamore?.23:.21);
  const rotation=new T.Quaternion().setFromEuler(new T.Euler((random()-.5)*1.9,random()*TAU,(random()-.5)*1.7));
  const shade=.76+random()*.37;
  // Keep the original random sequence and sample every crown lobe evenly.
  if(!compact||Math.floor(i/centers.length)%4===i%4)
   builder.leaf(species,p,compact?size*1.75:size,rotation,shade,detail);
 }
}

function shrub(builder:PlantBuilder,species:'gray-dogwood'|'ninebark',detail:JeffersonFloraDetail){
 const spec=JEFFERSON_FLORA_SPECS[species],random=generator(species==='ninebark'?55319:55107),near=detail==='near';
 const dogwood=species==='gray-dogwood',bark=dogwood?[0x77776a,0x8a8171,0x80675c]:[0x887053,0x9d7b58,0x6e604c];
 const ends:T.Vector3[]=[];
 for(let i=0;i<11;i++){
  const angle=i*2.399963,r=.14+random()*.13;
  const start=new T.Vector3(Math.cos(angle)*r,0,Math.sin(angle)*r);
  const end=new T.Vector3(Math.cos(angle)*spec.crownRadiusMeters*.66,spec.heightMeters*(.65+random()*.27),Math.sin(angle)*spec.crownRadiusMeters*.66);
  const path=curvedBranch(start,end,spec.heightMeters*.20,5);ends.push(end);
  builder.tube(path,[.035,.029,.022,.015,.008,.003],near?5:3,bark,i);
  for(let j=0;j<2;j++){
   const a=angle+(j===0?-.8:.8),tip=path[3].clone().add(new T.Vector3(Math.cos(a)*.56,.42,Math.sin(a)*.56));
   builder.tube(curvedBranch(path[2],tip,.10,2),[.012,.007,.002],near?4:3,bark,i+j);ends.push(tip);
  }
 }
 const count=dogwood?504:480;
 for(let i=0;i<count;i++){
  const end=ends[i%ends.length],a=random()*TAU,v=random()*2-1,r=Math.pow(random(),.5)*.47;
  const p=end.clone().add(new T.Vector3(Math.cos(a)*r,v*.31,Math.sin(a)*r));
  const q=new T.Quaternion().setFromEuler(new T.Euler((random()-.5)*1.8,random()*TAU,(random()-.5)*1.4));
  builder.leaf(species,p,(dogwood?.17:.18)+random()*.13,q,.80+random()*.30,detail);
 }
 // Summer fruit/flower cues remain small: gray dogwood's pale fruit on red
 // stalks, ninebark's pale clustered flowers. Neither becomes a coloured blob.
 for(let i=0;i<(dogwood?9:8);i++){
  const center=ends[i*3].clone().add(new T.Vector3(0,.08,0));
  const count=near?7:3;
  for(let j=0;j<count;j++){
   const a=j*2.399963,r=.035+random()*.055,p=center.clone().add(new T.Vector3(Math.cos(a)*r,.015+random()*.04,Math.sin(a)*r));
   if(dogwood)builder.tube([center,p],[.003,.002],3,[0xa1473d],j);
   dome(builder,p,dogwood?.019:.028,dogwood?0xd8d6b7:0xe5dec8,near?6:4,.65);builder.flowerCount++;
  }
 }
}

function dome(builder:PlantBuilder,p:T.Vector3,radius:number,color:number,sides:number,rise:number){
 const top=p.clone().add(new T.Vector3(0,radius*rise,0));
 for(let j=0;j<sides;j++){
  const a=j*TAU/sides,b=(j+1)*TAU/sides;
  builder.triangle(top,p.clone().add(new T.Vector3(Math.cos(b)*radius,0,Math.sin(b)*radius)),p.clone().add(new T.Vector3(Math.cos(a)*radius,0,Math.sin(a)*radius)),tint(color,.94+(j%2)*.06),2);
 }
}

function flowerClump(builder:PlantBuilder,species:'wild-bergamot'|'black-eyed-susan',detail:JeffersonFloraDetail){
 const random=generator(species==='wild-bergamot'?67103:67307),spec=JEFFERSON_FLORA_SPECS[species],near=detail==='near',bergamot=species==='wild-bergamot';
 const heads=bergamot?7:8;
 for(let i=0;i<heads;i++){
  const ornament=generator(11993+i*1871);
  const angle=i*2.399963,r=(i===0?0:.13+random()*.12),base=new T.Vector3(Math.cos(angle)*r,0,Math.sin(angle)*r);
  const h=spec.heightMeters*(.65+random()*.32),top=base.clone().add(new T.Vector3(Math.cos(angle)*.06,h,Math.sin(angle)*.06));
  const stalk=curvedBranch(base,top,.025,3);builder.tube(stalk,[.006,.005,.0037,.0025],bergamot?4:near?5:3,[0x6e8150],i);
  for(let k=0;k<3;k++)for(let side=0;side<(bergamot?2:1);side++){
   const y=.15+k*h*.20,a=angle+k*1.5+side*Math.PI,p=base.clone().add(new T.Vector3(0,y,0));
   const q=new T.Quaternion().setFromEuler(new T.Euler(-.24,a,.13));
   builder.leaf(species,p,.15+random()*.12,q,.90+random()*.15,detail);
  }
  if(bergamot){
   dome(builder,top,.035,0x6b744e,near?9:5,.25);
   const count=near?16:9;
   for(let j=0;j<count;j++){
    const a=j*2.399963,r=.022+ornament()*.028;
    const foot=top.clone().add(new T.Vector3(Math.cos(a)*r,0,Math.sin(a)*r));
    const bend=foot.clone().add(new T.Vector3(Math.cos(a)*.012,.025,Math.sin(a)*.012));
    const tip=bend.clone().add(new T.Vector3(Math.cos(a)*.018,.018+ornament()*.018,Math.sin(a)*.018));
    builder.tube([foot,bend,tip],[.0038,.0048,.0056],near?4:3,[0xc6a4cd,0xb78bbf,0xd6badc],j,2);
    const left=tip.clone().add(new T.Vector3(-Math.sin(a)*.006,.004,Math.cos(a)*.006));
    const right=tip.clone().add(new T.Vector3(Math.sin(a)*.006,.004,-Math.cos(a)*.006));
    const lip=tip.clone().add(new T.Vector3(Math.cos(a)*.012,-.002,Math.sin(a)*.012));
    builder.triangle(left,right,lip,tint(0xd2b4d8),2);
   }
  }else{
   dome(builder,top,.021,0x49321e,near?10:6,1.05);
   for(let j=0;j<(near?12:8);j++){
    const a=j*TAU/(near?12:8),direction=new T.Vector3(Math.cos(a),0,Math.sin(a)),side=new T.Vector3(-Math.sin(a),0,Math.cos(a));
    const root=top.clone().addScaledVector(direction,.015),middle=top.clone().addScaledVector(direction,.055).add(new T.Vector3(0,-.006,0));
    const tip=top.clone().addScaledVector(direction,.083+ornament()*.011).add(new T.Vector3(0,-.025,0));
    const left=middle.clone().addScaledVector(side,.010),right=middle.clone().addScaledVector(side,-.010);
    builder.triangle(root,left,tip,tint(0xe3b82d,.96),2);builder.triangle(root,tip,right,tint(0xedc43b),2);
   }
  }
  builder.flowerCount++;
 }
}

export function jeffersonFloraMaterial(species:JeffersonFloraSpecies){
 const material=new T.MeshStandardMaterial({name:'Jefferson native '+species,color:0xffffff,vertexColors:true,roughness:.91,metalness:0,side:T.DoubleSide});
 material.userData.jeffersonEcologyAsset=true;material.userData.ecologySpecies=species;
 return material;
}

export function createJeffersonFloraModel(species:JeffersonFloraSpecies,detail:JeffersonFloraDetail,compact=false):JeffersonFloraModel {
 const spec=JEFFERSON_FLORA_SPECS[species];
 if(!spec)throw new Error('Unknown Jefferson flora species: '+species);
 if(detail!=='near'&&detail!=='far')throw new Error('Unknown Jefferson flora detail: '+detail);
 const builder=new PlantBuilder();
 if(species==='cottonwood'||species==='sycamore')tree(builder,species,detail,compact&&detail==='far');
 else if(species==='gray-dogwood'||species==='ninebark')shrub(builder,species,detail);
 else flowerClump(builder,species,detail);
 const geometry=builder.finish();geometry.name='Jefferson flora '+species+' '+detail;
 const box=geometry.boundingBox!,p=geometry.getAttribute('position');let radius=0,basal=0;
 for(let i=0;i<p.count;i++){
  const r=Math.hypot(p.getX(i),p.getZ(i));radius=Math.max(radius,r);
  if(p.getY(i)<.15)basal=Math.max(basal,r);
 }
 const bounds={minY:box.min.y,maxY:box.max.y,heightMeters:box.max.y-box.min.y,radiusMeters:radius,basalRadiusMeters:basal};
 const material=jeffersonFloraMaterial(species);
 geometry.userData={...geometry.userData,ecologySpecies:species,ecologyDetail:detail,leafCount:builder.leafCount,flowerCount:builder.flowerCount,authoredGeometry:true,leafShape:spec.leafShape};
 return{species,detail,geometry,material,bounds,triangleCount:p.count/3,leafCount:builder.leafCount,flowerCount:builder.flowerCount};
}
