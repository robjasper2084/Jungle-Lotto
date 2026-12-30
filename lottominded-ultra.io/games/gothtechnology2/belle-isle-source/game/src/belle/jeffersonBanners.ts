import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Road lamp origins and arm directions from planStreetLights. Each is the
// nearest pole on the correct road within 26 m of a Blender street banner.
// Bake the matches to avoid rebuilding the city-wide lighting plan at load.
const fixtures=[
 // East Jefferson Avenue. Center 5.375 m above pole base.
 [-162.84281,7.375,49.49533,-0.49647,-0.86805],
 [-132.57811,7.375,44.13442,0.49225,0.87046],
 [-134.99983,7.375,13.76907,0.50591,0.86258],
 [-87.69426,7.375,38.41189,-0.48064,-0.87692],
 [37.36582,7.375,-33.15414,-0.51254,-0.85866],
 [15.85037,7.375,-73.95149,0.51134,0.85938],
 [51.92591,7.375,-95.43367,0.5125,0.85869],
 [110.7382,7.375,-132.821,0.68595,0.72765],
 [155.24202,7.375,-118.08963,-0.74458,-0.66754],
 [153.06712,7.375,-148.35836,-0.63982,-0.76852],
 // East Grand Boulevard. Center 4.935 m above pole base.
 [96.33241,10.83183,140.74427,-0.92707,0.37488],
 [69.03015,9.8765,106.17035,0.94352,-0.33131],
 [43.93622,7.79001,45.08128,0.94,-0.34118],
 [9.38192,7.10399,28.34685,0.86915,-0.49456],
 [-36.49686,6.935,-49.54718,0.91761,-0.39748],
 [-34.8559,6.935,-76.42791,-0.90197,0.43179],
 [-63.0106,6.935,-109.51234,0.90184,-0.43208],
 [-38.35938,6.935,-125.74049,-0.89697,0.44209],
 [-64.46791,6.935,-175.22879,-0.89081,0.45438],
 [-95.33801,6.935,-187.88328,0.98452,-0.17527],
 [-109.83695,6.935,-227.58816,0.89948,-0.43696],
 [-116.04648,6.935,-271.26529,-0.89948,0.43696],
 [-146.54194,6.935,-303.14438,0.89948,-0.43696],
] as const;

// The source has a 46 mm thick navy panel and three raised 69 mm bands.
// Match their grid lines so all four pieces bend together, including edges.
function bannerGeometry(){
 const span=Array.from({length:7},(_,i)=>.065+.83*i/6);
 function panel(xs:number[],ys:number[],depth:number,r:number,g:number,b:number){
  const nx=xs.length-1,ny=ys.length-1;
  const part=new T.BoxGeometry(1,1,depth,nx,ny,1);
  const p=part.attributes.position;
  const colors=new T.BufferAttribute(new Float32Array(3*p.count),3);
  for(let i=0;i<p.count;i++){
   p.setX(i,xs[Math.round((p.getX(i)+.5)*nx)]);
   p.setY(i,ys[Math.round((p.getY(i)+.5)*ny)]);
   colors.setXYZ(i,r,g,b);
  }
  part.setAttribute('color',colors);
  return part;
 }
 const pieces=[
  panel([.05,...span,.91],[-1.025,-.915,-.765,-.655,-.505,-.395,-.245,.009,.263,.517,.771,1.025],.046,.0037,.0303,.0546),
  panel(span,[-.915,-.765],.069,.0037,.0892,.0781),
  panel(span,[-.655,-.505],.069,.8513,.4591,.0718),
  panel(span,[-.395,-.245],.069,.2468,.0242,.0152)
 ];
 const geometry=mergeGeometries(pieces,false)!;
 for(const piece of pieces)piece.dispose();
 return geometry;
}

type Scalar={value:number};
export function jeffersonBanners(seconds:Scalar,motion:Scalar){
 const cloth=new T.MeshStandardMaterial({roughness:.88,vertexColors:true});
 const mesh=new T.InstancedMesh(bannerGeometry(),cloth,fixtures.length);
 mesh.name='Jefferson and Grand • striped pole banners';
 mesh.castShadow=mesh.receiveShadow=true;
 mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
 mesh.customDistanceMaterial=new T.MeshDistanceMaterial();
 for(const material of [cloth,mesh.customDepthMaterial,mesh.customDistanceMaterial]){
  material.customProgramCacheKey=()=> 'jefferson-banner-1';
  material.onBeforeCompile=s=>{
   Object.assign(s.uniforms,{jfTime:seconds,jfMotion:motion});
   // Keep the first 11 cm fixed inside the pole. Bend in local Z and use
   // the same field and derivatives for the cloth, normals and shadows.
   s.vertexShader='uniform float jfTime,jfMotion;\n'+s.vertexShader
    .replace('void main() {',`void main() {
      float reach=max(0.,position.x-.11)/.80;
      float gust=2.1*jfTime-4.4*reach+1.9*position.y+dot(instanceMatrix[3].xz,vec2(.13,.21));
      float wave=(.050*sin(gust)+.014*sin(1.87*gust))*jfMotion;
    `)
    .replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float slope=(.050*cos(gust)+.02618*cos(1.87*gust))*jfMotion*reach;
      objectNormal.xy-=objectNormal.z*step(.11,position.x)*vec2((wave-4.4*slope)/.80,1.9*slope);
    `)
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.z+=reach*wave;
    `);
  };
 }
 const m=new T.Matrix4();
 fixtures.forEach(([x,y,z,dx,dz],i)=>mesh.setMatrixAt(i,m.makeRotationY(Math.atan2(-dz,dx)).setPosition(x,y,z)));
 mesh.computeBoundingSphere();
 mesh.boundingSphere!.radius+=.065;
 mesh.updateMatrix();mesh.matrixAutoUpdate=false;
 return mesh;
}
