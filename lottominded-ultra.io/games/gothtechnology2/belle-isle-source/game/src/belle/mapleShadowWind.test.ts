import assert from 'node:assert/strict';
import test from 'node:test';
import {BufferAttribute,BufferGeometry,ShaderLib,Vector2} from 'three';
import {mapleColorWindVertex,mapleShadowWindVertex,prepareMapleShadowWind,updateMapleShadowWind} from './mapleShadowWind.ts';

test('maple depth reproduces the authored crown wind across heights, directions and wind strengths', () => {
  const geo=new BufferGeometry(), points=[];
  for(let i=0;i<500;i++)points.push(i/10, i/30-2, Math.cos(i)*8);
  const positions=new BufferAttribute(new Float32Array(points),3);
  geo.setAttribute('position',positions);
  const range=new Vector2(1,11), temporal=prepareMapleShadowWind(geo,range);
  const basis=geo.getAttribute('belleMapleWindBasis');
  assert.equal(geo.getAttribute('position'),positions);
  assert.equal(basis.count,positions.count);
  for(const time of [0,1.073,57.731,300.254,3600,21600]){
    updateMapleShadowWind(temporal.value,time);
    const {x,y,z,w}=temporal.value;
    for(let i=0;i<positions.count;i++){
      const py=positions.getY(i), pz=positions.getZ(i), pin=Math.max(0,Math.min(1,(py-1)/10));
      const f=Math.fround;
      const original=f(f(f(f(time)*f(2.1))+f(f(py/10)*5))+f(f(pz/10)*3));
      for(const amount of [0,.12,.24]){
        const dx=amount*(basis.getX(i)*x+basis.getY(i)*y);
        const dz=amount*(basis.getZ(i)*z+basis.getW(i)*w);
        const tolerance=.000001+Math.abs(original)*2**-22*amount;
        assert.ok(Math.abs(dx-Math.sin(original)*pin*pin*amount)<=tolerance);
        assert.ok(Math.abs(dz-Math.cos(f(original*f(.79)))*.55*pin*pin*amount)<=tolerance);
      }
    }
  }
});

test('lit maple normals retain both authored bend slopes at and beyond the pinned crown limits',()=>{
 const geo=new BufferGeometry(),range=new Vector2(-2,9),coords=[];
 for(let i=-2;i<20;i++)coords.push(0,i-2,i*.19);
 const positions=new BufferAttribute(new Float32Array(coords),3);geo.setAttribute('position',positions);
 const phase=prepareMapleShadowWind(geo,range),slopes=geo.getAttribute('belleMapleWindSlope');
 for(const time of [0,.42,57,600]){
  updateMapleShadowWind(phase.value,time);
  const {x,y,z,w}=phase.value,span=range.y-range.x;
  for(let i=0;i<positions.count;i++){
   const py=positions.getY(i),pin=Math.min(1,Math.max(0,(py-range.x)/span)),d=py>=range.x&&py<range.y?1:0;
   const angle=Math.fround(Math.fround(time)*Math.fround(2.1))+py/span*5+positions.getZ(i)/span*3;
   const dx=(2*pin*d*Math.sin(angle)+5*pin*pin*Math.cos(angle))/span;
   const dz=.55*(2*pin*d*Math.cos(angle*.79)-3.95*pin*pin*Math.sin(angle*.79))/span;
   assert(Math.abs(slopes.getX(i)*x+slopes.getY(i)*y-dx)<1e-6);
   assert(Math.abs(slopes.getZ(i)*z+slopes.getW(i)*w-dz)<1e-6);
  }
 }
 const shader=mapleColorWindVertex(ShaderLib.standard.vertexShader);
 assert.match(shader,/objectNormal=normalize\(objectNormal\)/);
 for(const chunk of ShaderLib.standard.vertexShader.matchAll(/#include <[^>]+>/g))assert(shader.includes(chunk[0]));
});

test('depth wind uses the original Three depth pipeline and moves only the transformed leaf positions',()=>{
  const vertex=mapleShadowWindVertex(ShaderLib.depth.vertexShader);
  assert.match(vertex,/dot\(belleMapleWindBasis/);
  assert.doesNotMatch(vertex,/\b(?:sin|cos)\(/);
  for(const chunk of ShaderLib.depth.vertexShader.matchAll(/#include <[^>]+>/g)) assert.ok(vertex.includes(chunk[0]));
});
