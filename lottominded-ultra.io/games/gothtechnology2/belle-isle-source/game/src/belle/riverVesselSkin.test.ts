import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {vesselModel} from './riverVessels.ts';

const fleet=[['freighter',190,23],['freighter',170,22],['tanker',145,21],['excursion',63,14],['fishing',6.5,2.5]] as const;
test('each fleet livery has continuous stern-to-bow coordinates on both sides and excludes glazing, rails and decks',()=>{
 for(const [kind,length,width] of fleet)for(const detailed of [false,true]){
  const boat=vesselModel(kind,length,width,true,detailed);
  try{
   const mesh=boat.group.children[0] as T.Mesh;
   const {position:p,riverPaint:paint,uv,marineSurface:roles}=mesh.geometry.attributes;
   assert.equal(p.count,paint.count);
   let port=0,starboard=0;
   const v=new Set<number>();
   for(let i=0;i<p.count;i+=3){
    const mask=paint.getX(i);
    assert(mask===0||mask===1);
    for(let j=i;j<i+3;j++){
     assert.equal(paint.getX(j),mask);
     if(!mask)continue;
     assert.equal(roles.getX(j),0);
     const s=uv.getX(j),t=uv.getY(j);
     assert(s>=0&&s<=1&&t>=0&&t<=1);
     if(detailed){
      assert(Math.abs(s-(p.getZ(j)/length+.5))<1e-5);
      assert(p.getY(j)>0);
     }
     v.add(Math.round(t));
     if(p.getX(j)>0)port++;else if(p.getX(j)<0)starboard++;
    }
   }
   assert(port&&starboard,kind+' missing side UVs');
   assert.equal(v.size,2);
   if(detailed)assert.equal(port,starboard);
   assert.equal(boat.group.children.length,2);
   assert.equal(mesh.geometry.groups.length,0);
  }finally{boat.dispose();}
 }
});

test('pilothouses have working glass coverage, helm consoles and distinct cargo gear within the existing draw budget',()=>{
 for(const [kind,length,width] of fleet){
  const boat=vesselModel(kind,length,width,true);
  try{
   const mesh=boat.group.children[0] as T.Mesh;
   const {color,marineSurface:role}=mesh.geometry.attributes;
   assert.equal(color.itemSize,4);
   let glass=0;
   for(let i=0;i<color.count;i++){
    const coverage=color.getW(i);
    if(coverage===1)continue;
    assert(coverage>.25&&coverage<.75);
    assert.equal(role.getX(i),2);
    glass++;
   }
   assert(glass>0);
   const features=boat.realism.details!.features;
   if(kind!=='fishing')assert(features.includes('glazed-wheelhouse')&&features.includes('helm-console'));
   if(kind==='freighter')assert(features.includes('self-unloader-boom'));
   if(kind==='tanker')assert(features.includes('hose-crane'));
  }finally{boat.dispose();}
 }
});
