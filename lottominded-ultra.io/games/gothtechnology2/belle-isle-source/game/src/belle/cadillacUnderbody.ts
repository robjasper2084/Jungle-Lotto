import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

type XYZ=[number,number,number];
const frame=0x38414a,deck=0x525a63,edge=0x89939b,steel=0xadb5be,alloy=0xd7dbe0;
const bronze=0xc59554,copper=0xd2925e,brass=0xf3c76c,boot=0x202730,supply=0xb32632;

// All dimensions are in the red body's local metres, with the nose at +Z.
// The common floor is almost flush with the minimum-height ground limit.
// Deep components live inside the existing axle pockets, never below the sill.
function makeUnderbody(){
  const parts:T.BufferGeometry[]=[],tint=new T.Color();
  const up=new T.Vector3(0,1,0);
  function add(g:T.BufferGeometry,color:number){
    const n=g.getAttribute('normal'),rgb=new Float32Array(n.count*3);
    for(let i=0;i<n.count;i++){
      const shade=.78+.22*Math.abs(n.getY(i));
      tint.setHex(color).multiplyScalar(shade).toArray(rgb,i*3);
    }
    g.deleteAttribute('uv');g.setAttribute('color',new T.BufferAttribute(rgb,3));
    parts.push(g);
  }
  // y denotes the exposed lower surface of each box.
  function bar(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    add(new T.BoxGeometry(w,h,d).translate(x,y+h/2,z),color);
  }
  function pin(x:number,y:number,z:number,r=.009,color=alloy){
    add(new T.CylinderGeometry(r,r,.013,6).translate(x,y+.0065,z),color);
  }
  function line(path:XYZ[],radius:number,color:number){
    const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)));
    add(new T.TubeGeometry(curve,(path.length-1)*2,radius,7,false),color);
  }
  function collar(a:XYZ,b:XYZ,r:number,color:number){
    const start=new T.Vector3(...a),end=new T.Vector3(...b);
    const axis=end.clone().sub(start);
    const g=new T.CylinderGeometry(r,r,axis.length(),8);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
    const midpoint=start.lerp(end,.5);
    add(g.translate(midpoint.x,midpoint.y,midpoint.z),color);
  }
  // Pressed octagonal shells with an angled return lip around the lower face.
  function pan(x:number,y:number,z:number,w:number,h:number,d:number,bevel:number,color:number){
    const v:number[]=[],idx:number[]=[];
    for(const [inset,height] of [[bevel,0],[0,Math.min(bevel,h*.65)],[0,h]]){
      const a=w/2-inset,b=d/2-inset,k=Math.min(a*.5,b*.5,2*bevel);
      for(const [u,p] of [[-a+k,-b],[a-k,-b],[a,-b+k],[a,b-k],[a-k,b],[-a+k,b],[-a,b-k],[-a,-b+k]])v.push(x+u,y+height,z+p);
    }
    for(let j=1;j<7;j++)idx.push(0,j,j+1,16,17+j,16+j);
    for(const base of [0,8])for(let i=0;i<8;i++){
      const a=base+i,b=base+(i+1)%8;
      idx.push(a,a+8,b+8,a,b+8,b);
    }
    const part=new T.BufferGeometry();
    part.setAttribute('position',new T.Float32BufferAttribute(v,3));part.setIndex(idx);
    part.computeVertexNormals();add(part,color);
  }

  // Recessed aluminium oil pan, gasket seam, strengthening fins and drain plug.
  pan(0,.508,1.596,.352,.209,.278,.016,frame);
  pan(0,.482,1.596,.368,.037,.294,.008,edge);
  pan(0,.405,1.596,.302,.079,.238,.020,deck);
  for(let i=-4;i<=4;i++)bar(.028*i,.398,1.61,.010,.012,.158,steel);
  for(const x of [-.162,.162])for(const z of [1.49,1.56,1.63,1.70])pin(x,.475,z);
  pin(0,.393,1.519,.014,bronze);

  // Rear seat pan, boxed upper frame and a pair of over-axle exhaust bends.
  pan(0,.66,-1.605,.306,.096,.262,.022,deck);
  for(const x of [-.10,-.05,0,.05,.10])bar(x,.653,-1.605,.016,.012,.19,edge);
  for(const sign of [-1,1]){
    const x=sign*.309;
    // Top caps join the chassis on both sides of the spring seats.
    for(const station of [1.605,-1.605]){
      const rear=station<0,y=rear ? .623 : .581;
      pan(x,y,station,.085,.137,.258,.009,frame);
      bar(x,y-.004,station,.049,.008,.211,edge);
      for(const dz of [-.081,.081])pin(x,y-.011,station+dz,.011,brass);
    }
    const a=sign*.219;
    line([[a,.40,-1.228],[a,.55,-1.342],[a,.61,-1.505],[a,.613,-1.702],[a,.520,-1.865],[a,.404,-1.95]],.027,steel);
    collar([a,.419,-1.241],[a,.493,-1.292],.033,bronze);
    collar([a,.525,-1.855],[a,.45,-1.92],.033,bronze);
    collar([a,.621,-1.591],[a,.619,-1.633],.031,bronze);
    bar(a,.634,-1.612,.018,.124,.023,frame);
    const b=sign*.246;
    line([[b,.409,1.27],[b,.507,1.385],[b,.531,1.497],[b,.543,1.689],[b,.462,1.805],[b,.422,1.91]],.022,bronze);
    collar([b,.435,1.298],[b,.489,1.36],.028,steel);
    collar([b,.443,1.849],[b,.422,1.91],.028,steel);
    collar([b,.5415,1.566],[b,.546,1.608],.026,steel);
    bar(b,.557,1.585,.016,.162,.018,frame);

    // Route both lines through brass unions set into the well roof. The
    // narrower front loop clears the two upright wishbone pivots.
    for(const station of [1.605,-1.605]){
      const rail=sign*.374,span=station<0 ? .12 : .077,y=station<0 ? .644 : .606;
      const start=station-span,end=station+span;
      for(const z of [start,end])bar(rail,y+.067,z,.055,.054,.03,edge);
      for(const d of [-1,1]){
        const cx=rail+d*.0105;
        line([[cx,y+.073,start],[cx,y+.025,start+.003],[cx,y,station],
          [cx,y+.025,end-.003],[cx,y+.073,end]],.0065,d===1?supply:boot);
        for(const z of [start,end])collar([cx,y+.038,z],[cx,y+.074,z],.0098,brass);
      }
      bar((rail+x)*.5,y-.013,station,Math.abs(rail-x)+.041,.02,.020,steel);
    }

    // Boxed side rails and service lines sit flush under the centre floor.
    bar(sign*.559,.241,0,.098,.019,1.91,frame);
    bar(sign*.559,.240,0,.061,.004,1.85,deck);
    for(const dz of [-.82,-.325,.325,.82]){
      bar(sign*.559,.2395,dz,.122,.016,.047,edge);
      pin(sign*.559,.2383,dz,.013,brass);
    }
    for(const dz of [-.803,-.25,.298,.844]){
      pan(sign*.37,.2415,dz,.245,.016,.48,.012,deck);
      for(const offset of [-.058,0,.058])bar(sign*.37+offset,.240,dz,.012,.006,.367,edge);
    }
    const pipe=sign*.197;
    pan(pipe,.241,-.015,.133,.022,2.27,.017,edge);
    bar(pipe,.240,-.016,.062,.012,2.18,steel);
    for(const dz of [-.73,.59])bar(pipe,.239,dz,.102,.007,.025,bronze);
    // Sweep both service lines inboard into their terminal clamps. This
    // keeps them clear when one ram is extended and the others are dumped.
    for(const [offset,color] of [[0,copper],[.019,boot]]){
      const cx=sign*(.650+offset),dx=sign*(.056+offset*.25);
      bar(cx,.240,0,.009,.013,1.2,color);
      for(const end of [-1,1]){
        const dz=end*.22;
        add(new T.BoxGeometry(.009,.013,Math.hypot(dx,dz)+.004)
          .rotateY(-Math.atan2(dx,dz)).translate(cx-dx*.5,.2465,end*.71),color);
      }
    }
    for(const dz of [-.36,.36])bar(sign*.659,.239,dz,.057,.02,.022,steel);
  }
  // Centre bearing shield and two retaining bands.
  pan(0,.2415,0,.192,.022,2.28,.012,frame);
  bar(0,.24,0,.109,.008,2.13,deck);
  for(const z of [-.91,.887]){
    bar(0,.239,z,.211,.012,.053,edge);
    for(const x of [-.079,.079])pin(x,.2383,z,.011);
  }

  // The long rear overhang can dip close to the road with the nose up.
  // Recess the tank and tailpipes, and follow the kick-up of the trunk pan.
  const tankStart=parts.length;
  pan(0,.005,.022,.97,.031,.667,.012,edge);
  pan(0,0,.022,.939,.023,.637,.018,deck);
  for(const x of [-.37,-.135,-.067,0,.067,.135,.37])bar(x,-.0018,.022,.024,.007,.506,edge);
  for(const side of [-1,1]){
    const strap=side*.255,pipe=side*.581;
    bar(strap,-.003,.022,.063,.042,.75,steel);
    for(const dz of [-.327,.371]){
      bar(strap,-.004,dz,.088,.044,.06,frame);
      pin(strap,-.006,dz,.017,brass);
    }

    // Continue the bends from the axle well around the tank. A pair of
    // hangers and a rolled bright lip finish each stainless tailpipe.
    line([[side*.219,.149,.54],[side*.219,.075,.531],[side*.25,.048,.509],
      [side*.46,.04,.452],[side*.552,.039,.414],[pipe,.0385,.372],[pipe,.037,.302]],.026,steel);
    collar([pipe,.0372,.31],[pipe,.0235,-.376],.026,steel);
    for(const dz of [.245,-.216]){
      const height=.032+dz*.02;
      bar(pipe,height-.019,dz,.117,.028,.032,frame);
      collar([pipe,height,dz+.018],[pipe,height,dz-.018],.029,bronze);
    }
    collar([pipe,.027,-.355],[pipe,.027,-.452],.032,alloy);
    collar([pipe,.027,-.452],[pipe,.027,-.453],.027,boot);
  }
  for(let i=tankStart;i<parts.length;i++)parts[i].rotateX(.08).translate(0,.296,-2.5);

  // Slotted splash guard in the shallow recess beneath the front valance.
  pan(0,.304,2.134,1.53,.026,.226,.012,frame);
  for(const side of [-1,1]){
    const anchor=side*.661;
    bar(anchor,.301,2.134,.069,.01,.176,edge);
    for(const dz of [2.078,2.19])pin(anchor,.298,dz,.014,alloy);
    for(let i=0;i<4;i++){
      const x=side*(.105+.135*i);
      bar(x,.302,2.135,.102,.007,.068,boot);
      bar(x,.299,2.172,.112,.009,.014,steel);
    }
  }

  const geometry=mergeGeometries(parts)!;
  for(const part of parts)part.dispose();
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const material=new T.MeshStandardMaterial({name:'Cadillac plated chassis',vertexColors:true,roughness:.38,metalness:.52});
  return {geometry,material,users:0};
}

let shared:ReturnType<typeof makeUnderbody>|undefined;
export function fitCadillacUnderbody(chassis:T.Object3D){
  const kit=shared??=makeUnderbody();
  const mesh=new T.Mesh(kit.geometry,kit.material);
  mesh.name='Cadillac_Underbody';
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.matrixAutoUpdate=false;
  chassis.add(mesh);kit.users++;
  let disposed=false;
  return ()=>{
    if(disposed)return;
    disposed=true;mesh.removeFromParent();
    if(--kit.users===0){
      kit.geometry.dispose();kit.material.dispose();shared=undefined;
    }
  };
}
