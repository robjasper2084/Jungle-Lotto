import * as T from 'three';
import {siteSkin} from './siteSkin.ts';
import {SiteGeometry} from './siteGeometry.ts';

export function finishNatureCenter(root:T.Object3D){
  const parts=new Map<string,T.Mesh>();
  root.traverse(o=>{if(o instanceof T.Mesh&&o.name.startsWith('368859182_'))parts.set(o.material.name,o);});
  const disc=parts.get('Nature Center yellow entrance disc'),wall=parts.get('Nature Center gray metal cladding');
  if(!disc||!wall)return;
  const siding=new T.MeshStandardMaterial({name:'Nature Center brown vertical siding',map:siteSkin('siding'),roughness:.83});
  const geo=wall.geometry.clone(),p=geo.getAttribute('position'),n=geo.getAttribute('normal'),uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){
    uv[i*2]=(Math.abs(n.getX(i))>Math.abs(n.getZ(i))?p.getZ(i):p.getX(i))/3;
    uv[i*2+1]=p.getY(i)/3;
  }
  geo.setAttribute('uv',new T.BufferAttribute(uv,2));wall.geometry=geo;wall.material=siding;
  const seams=parts.get('Nature Center panel seams');
  if(seams?.material instanceof T.MeshStandardMaterial){const m=seams.material.clone();m.color.set(0x504035);seams.material=m;}
  const entry=new T.Group();
  entry.name='368859182_Nature Center visitor entrance';
  entry.position.copy(disc.position);entry.quaternion.copy(disc.quaternion);entry.scale.copy(disc.scale);
  root.add(entry);
  const wood=new T.MeshStandardMaterial({name:'Nature Center cedar rails',map:siteSkin('pier'),color:0xc5a88a,roughness:.92});
  const metal=new T.MeshStandardMaterial({name:'Nature Center window frames',color:0x353a36,roughness:.54});
  const yellow=new T.MeshStandardMaterial({name:'Nature Center welcome flag',color:0xe9bf27,side:T.DoubleSide});
  const glazing=new T.MeshStandardMaterial({name:'Nature Center entrance glazing',color:0x51645e,metalness:.25,roughness:.19});
  const b=new SiteGeometry();
  // Box canopy overlaps the straight edge of the large yellow half-disc.
  b.box(siding,-2,4.28,11.6,12.05,1.04,4.15);
  b.box(wood,-2,3.73,11.6,12.03,.08,4.1);
  b.box(glazing,.9,1.72,9.76,5.3,3.42,.08);
  for(const x of [-1.74,-.39,.9,2.19,3.54])b.box(metal,x,1.72,9.83,.055,3.42,.065);
  for(const y of [.11,2.56,3.4])b.box(metal,.9,y,9.83,5.33,.055,.07);

  for(const v of [10.2,12,13.8,15.6])b.box(wood,6.04,.53,v,.11,1.06,.11);
  for(const y of [.34,.83])b.box(wood,6.04,y,12.9,.08,.105,5.4);
  b.beam(metal,[-3.65,0,15.25],[-3.53,2.85,15.25],.035);
  const flag=new T.Shape();flag.moveTo(0,.22);flag.quadraticCurveTo(.12,1.83,.2,2.84);flag.quadraticCurveTo(1.08,3.18,.89,2.49);flag.quadraticCurveTo(.72,1.42,0,.22);
  const flagGeo=new T.ExtrudeGeometry(flag,{depth:.018,bevelEnabled:false,curveSegments:8});
  // Site parts use indexed geometry. The feather banner is a separate small mesh.
  const banner=new T.Mesh(flagGeo,yellow);banner.position.set(-3.65,0,15.25);banner.name='368859182_Yellow entrance feather flag';entry.add(banner);
  b.finish(entry,'368859182_Entrance');
}
