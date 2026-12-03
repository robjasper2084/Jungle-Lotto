import * as T from 'three';
// One static structure batch, two crowd batches and one waving-arm batch.
// Dimensions are provisional festival furniture, not surveyed architecture.
export function createFestivalScene(plan,{reduced=false}={}){
 const group=new T.Group();group.name='Hydrofest provisional festival';
 let equipment=0;
 const boxes=[],people=[],palette=[0x1f4b81,0xe8b63f,0xe0e5de,0x913d37,0x32694e,0x302e38],skins=[0xc1936b,0x9d704d,0xe2b38c,0x765039];
 const ground=.12;
 function box(site,x,y,z,sx,sy,sz,color,rotation=0){
  const c=Math.cos(site.heading),s=Math.sin(site.heading);
  boxes.push({x:site.x+c*x+s*z,y:ground+y,z:site.z-s*x+c*z,sx,sy,sz,color,heading:site.heading+rotation});
 }
 function person(site,x,y,z,index,crew=false){
  const c=Math.cos(site.heading),s=Math.sin(site.heading),side=site.side;
  people.push({x:site.x+c*x+s*z,y:ground+y,z:site.z-s*x+c*z,heading:site.heading-side*Math.PI/2,shirt:crew?0xf2a52b:palette[index%palette.length],skin:skins[(index*7)%skins.length],phase:index*1.618,crew});
 }
 for(const site of plan.sites){
  const {depth,length,side}=site;
  if(site.kind==='stand'){
   // Row heights rise away from the shoreline. All geometry remains inside the audited footprint.
   for(let row=0;row<4;row++){
    const x=side*(-3.5+row*2.1),h=.45*(row+1);
    box(site,x,h/2,0,2.0,h,length-2,0x8c9699);
    box(site,x+.45*side,h+.17,0,.50,.22,length-3,0x345369);
    for(let i=0;i<20;i++)person(site,x-.35*side,h,-(length-4)/2+(i+.5)*(length-4)/20,row*20+i);
   }
   for(const z of [-length/2+1,length/2-1])box(site,0,1.1,z,depth-1,.10,.12,0xd1d7d9);
   box(site,side*4.6,2.0,0,.14,.55,length-2,0xc1c9cf);
   for(const z of [-length/2+2,length/2-2])box(site,side*4.6,1.3,z,.16,2.6,.16,0x89979d);
  }else if(site.kind==='pit'){
   box(site,0,.12,0,depth-1,.24,length-1,0x777d80);
   for(const x of [-5.7,5.7])for(const z of [-8.7,8.7])box(site,x,1.8,z,.18,3.6,.18,0xb7c4c9);
   box(site,0,3.7,0,12.3,.30,18.3,0x1c465d);
   box(site,4.9,1,0,.65,1.7,7.3,0x9eaaa7);
   // Tool cabinets, service carts, spare-prop crates, benches and team canopy fascia.
   for(const z of [-6,0,6]){box(site,4.9,.64,z,.92,.8,1.55,z===0?0xd5b047:0x2b4c64);box(site,4.9,1.08,z,1,.09,1.65,0xd1d6d6);for(const q of [-.56,.56])box(site,4.9,.20,z+q,.46,.32,.26,0x252d33);equipment++;}
   for(const z of [-7.2,7.2]){box(site,1.6,.57,z,1.8,.66,1.2,0x877459);box(site,1.6,.93,z,1.9,.09,1.3,0xa89e85);equipment++;}
   box(site,-4.9,3.38,0,.18,.55,15,site.id.endsWith('west')?0x20a2e8:0xe9b62c);
   for(let i=0;i<8;i++)person(site,-4+(i%4)*2.1,.24,-5+Math.floor(i/4)*9,i,true);
  }else if(site.kind==='gantry'){
   box(site,0,.18,0,9,.36,13,0x737b7d);
   for(const x of [-3.8,3.8])for(const z of [-5,5])box(site,x,3.1,z,.45,6.2,.45,0xdca62a);
   for(const z of [-5,5])box(site,0,6.35,z,8.5,.5,.6,0xdca62a);
   box(site,0,6.7,0,.55,.35,10.8,0xa5b1b9);
   box(site,0,4.8,0,.07,3.4,.07,0x333b40);
   box(site,0,3.1,0,.35,.38,.22,0xdca62a);
  }else{
   box(site,0,1.5,0,6.9,3,8.8,0x17364c);
   box(site,-site.side*3.52,2.1,0,.12,1.05,6.8,0x86b7c8);
   box(site,0,3.25,0,7.4,.4,9.1,0xb6c4cb);
   box(site,0,4.9,0,.16,3.0,.16,0x808c91);
   box(site,0,6.25,0,1.8,.5,.6,0x30373b);
  }
 }
 const dummy=new T.Object3D(),color=new T.Color();
 function instances(geometry,items,transform,name){
  const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({color:0xffffff,roughness:.85}),items.length);
  mesh.name=name;
  for(let i=0;i<items.length;i++){const item=items[i];transform(dummy,item,0);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.set(item.color??item.shirt));}
  mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();group.add(mesh);return mesh;
 }
 const structure=instances(new T.BoxGeometry(1,1,1),boxes,(o,b)=>{o.position.set(b.x,b.y,b.z);o.rotation.set(0,b.heading,0);o.scale.set(b.sx,b.sy,b.sz);},'Festival structures');
 const bodies=instances(new T.BoxGeometry(1,1,1),people,(o,p)=>{o.position.set(p.x,p.y+.72,p.z);o.rotation.set(0,p.heading,0);o.scale.set(.42,.88,.30);},'Spectators and crews');
 const heads=instances(new T.IcosahedronGeometry(1,0),people.map(p=>({...p,color:p.skin})),(o,p)=>{o.position.set(p.x,p.y+1.31,p.z);o.rotation.set(0,0,0);o.scale.set(.155,.19,.155);},'Spectator heads');
 const armTransform=(o,p,t)=>{const rightX=Math.cos(p.heading),rightZ=-Math.sin(p.heading),wave=p.crew?.05:reduced?0:.35*Math.sin(t*2.8+p.phase);o.position.set(p.x+rightX*.28,p.y+.94+Math.abs(wave)*.35,p.z+rightZ*.28);o.rotation.set(0,p.heading, -.28-wave);o.scale.set(.12,.54,.13);};
 const arms=instances(new T.BoxGeometry(1,1,1),people,armTransform,'Cheering arms');
 arms.instanceMatrix.setUsage(T.DynamicDrawUsage);
 // Bound includes the whole fixed crowd, plus any sub-metre arm motion.
 if(arms.boundingSphere)arms.boundingSphere.radius+=1;
 let last=-1;
 return {group,counts:{structures:boxes.length,spectators:plan.spectators,crew:plan.crew,equipment,drawBatches:4},update(clockMs){
  const tick=Math.floor(clockMs/125);if(reduced||tick===last)return;last=tick;
  for(let i=0;i<people.length;i++){armTransform(dummy,people[i],tick*.125);dummy.updateMatrix();arms.setMatrixAt(i,dummy.matrix);}
  arms.instanceMatrix.needsUpdate=true;
 }};
}
