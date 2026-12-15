// A closed, cupped pinna. Cross sections run from the root through the
// broad middle to a rounded tip. The rim rolls forward at both edges.
// Columns are height, half-width (m), half-width of the ear in the atlas.
const earSections=[
 [0,.019,.135],[.10,.030,.202],[.23,.046,.273],[.38,.055,.308],
 [.52,.057,.319],[.64,.052,.298],[.75,.043,.251],[.84,.034,.202],
 [.92,.023,.137],[.975,.012,.079],[1,.003,.020]
];
export function deerEar(T,side,albino){
 const pos=[],indices=[],patch=[];
 const steps=10,stride=2*steps;
 const sin=.685+.036*side,cos=Math.sqrt(1-sin*sin);
 const tri=(a,b,c)=>side>0?indices.push(a,b,c):indices.push(a,c,b);
 for(let i=0;i<earSections.length;i++){
  const [t,width,atlasWidth]=earSections[i];
  for(let j=0;j<stride;j++){
   const inner=j<=steps,u=1-Math.abs(j/steps-1),lateral=u*2-1;
   const across=width*lateral,along=.208*t;
   const depth=width*(inner?-.42:-.73)*(1-lateral*lateral);
   pos.push(-.006-.048*t+depth-.15*across,
    .052+cos*along-sin*across,side*(.052+sin*along+cos*across));
   patch.push(Math.round(255*(.5+atlasWidth*lateral)),Math.round(255*(.985-.963*t)),
    inner?255:224,albino?255:0);
   if(i){
    const a=i*stride+j,b=i*stride+(j+1)%stride;
    tri(a-stride,a,b);tri(a-stride,b,b-stride);
   }
  }
 }
 const top=(earSections.length-1)*stride;
 for(let j=1;j<stride-1;j++){tri(0,j,j+1);tri(top,top+j+1,top+j);}
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geo.setAttribute('deerPatch',new T.Uint8BufferAttribute(patch,4,true));
 geo.setIndex(indices);geo.computeVertexNormals();
 return geo;
}

// Shape the damp muzzle pad around the two nostril recesses. Its back
// sits inside the baked bridge and the bottom narrows above the lip.
export function deerNose(T){
 const geo=new T.SphereGeometry(1,32,16);
 const pos=geo.attributes.position;
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  const hollow=Math.exp(-(((Math.abs(z)-.73+.09*y)/.17)**2+((y-.04)/.44)**2));
  const recess=x>0?x*hollow:0;
  pos.setXYZ(i,.273+.027*x-.005*y-.011*recess,-.114+.026*y,
   .043*z*(1+.09*y-.12*Math.max(0,-y))-.003*Math.sign(z)*recess);
 }
 geo.computeVertexNormals();
 return geo;
}

// The main beam sweeps out and then inward. Transport a radial frame along
// each branch to avoid exposed cylinders between the tines.
export function deerAntler(T,side,points){
 const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,side*z)));
 const segments=3*(points.length-1),sides=8;
 const {normals,binormals}=curve.computeFrenetFrames(segments,false);
 const pos=[],indices=[],v=new T.Vector3();
 for(let i=0;i<=segments;i++){
  const t=i/segments,u=curve.getUtoTmapping(t)*(points.length-1),k=Math.min(points.length-2,Math.floor(u));
  const radius=Math.max(.0005,T.MathUtils.lerp(points[k][3],points[k+1][3],u-k));
  const center=curve.getPointAt(t);
  for(let j=0;j<sides;j++){
   const a=2*Math.PI*j/sides;
   v.copy(center).addScaledVector(normals[i],radius*Math.cos(a)).addScaledVector(binormals[i],radius*Math.sin(a));
   pos.push(v.x,v.y,v.z);
   if(i){
    const p=i*sides+j,q=i*sides+(j+1)%sides;
    indices.push(p-sides,q-sides,q,p-sides,q,p);
   }
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(indices);
 geo.computeVertexNormals();return geo;
}
