import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {addIslandUtilityAccess} from './livingIsland.ts';

test('tablet pavement draw preserves the tiled vertex stream and material',()=>{
 const roads=[-410,320,-290,20,450].map((x,i)=>({
  id:String(i),points:[[x,-30],[x,30]],width:6,foot:i===1,
  highway:i===1?'footway':'service',surface:i===1?'paved':'asphalt'
 }));
 const map={island:[[-500,-100],[500,-100],[500,100],[-500,100]],roads};
 const terrain={land:()=>true,height:()=>0,bridge:()=>({active:false}),obstructed:()=>false,
  roadContact:{height:(x,z)=>.1+x*.0001+z*.001}};
 const original=new Scene(),tablet=new Scene();
 const a=addIslandUtilityAccess(original,map,terrain);
 const b=addIslandUtilityAccess(tablet,map,terrain,true);
 assert.deepEqual(a,b);
 assert.equal(a.walkAccess,1);assert.equal(a.roadCovers,4);
 assert.ok(original.children.length>2);assert.equal(tablet.children.length,1);
 const [joined]=tablet.children;
 assert.equal(joined.geometry.index,null);
 assert.deepEqual(Object.keys(joined.geometry.attributes),Object.keys(original.children[0].geometry.attributes));
 for(const key of Object.keys(joined.geometry.attributes)){
  const expected=Buffer.concat(original.children.map(o=>Buffer.from(o.geometry.attributes[key].array.buffer)));
  assert.deepEqual(Buffer.from(joined.geometry.attributes[key].array.buffer),expected,key);
 }
 for(const key of ['name','metalness','roughness','vertexColors','transparent','side','depthWrite'])
  assert.equal(joined.material[key],original.children[0].material[key]);
 assert.equal(joined.receiveShadow,true);
 const empty=new Scene();
 addIslandUtilityAccess(empty,{...map,roads:[]},terrain,true);
 assert.equal(empty.children.length,0);
});
