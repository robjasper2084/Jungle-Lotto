import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {MaritimeHullAppearance,parseMaritimeAppearance,type MaritimeAppearance} from './maritimeAppearance.ts';

const appearance:MaritimeAppearance={seed:1271,wear:.7,salt:.4,livery:'crimson'};
function vessel(){
 const root=new T.Group(),geometry=new T.BoxGeometry(),map=new T.Texture(),normal=new T.Texture();
 const paint=new T.MeshStandardMaterial({name:'2084 crimson marine paint',color:0x9d080b,roughness:.3,metalness:.45,map,normalMap:normal,emissive:0x080000});
 const carbon=new T.MeshStandardMaterial({name:'2084 matte carbon fiber',color:0x121b20,roughness:.45,metalness:.3});
 const decal=new T.MeshStandardMaterial({name:'2084 metallic decal',color:0xffeedd});
 const hook:T.Material['onBeforeCompile']=(shader)=>{shader.uniforms.authored={value:17};};paint.onBeforeCompile=hook;paint.customProgramCacheKey=()=> 'authored-hull';
 const hull=new T.Mesh(geometry,paint),deck=new T.Mesh(geometry,[paint,carbon]),logo=new T.Mesh(geometry,decal),sharedDecal=new T.Mesh(geometry,paint);
 hull.name='Racing hull';deck.name='Carbon deck';logo.name='LottoMind_2084_Decals';sharedDecal.name='Sponsor decal';root.add(hull,deck,logo,sharedDecal);
 return{root,hull,deck,logo,sharedDecal,paint,carbon,decal,geometry,map,normal};
}

test('hull appearance validates fixed choices and returns independent bounded records',()=>{
 const parsed=parseMaritimeAppearance(appearance);assert(parsed);parsed.wear=0;assert.equal(appearance.wear,.7);
 for(const bad of [null,[],{}, {...appearance,seed:2**32},{...appearance,salt:NaN},{...appearance,wear:-.1},{...appearance,livery:'custom-url'}])assert.equal(parseMaritimeAppearance(bad),null);
});

test('shared hulls own bounded clones while retaining authored maps, geometry, decals and shader hooks',()=>{
 const boat=vessel(),owner=new MaritimeHullAppearance(boat.root),baseColor=boat.paint.color.clone(),baseMaterials=boat.deck.material;
 const outOfBoat=new T.Mesh(boat.geometry,boat.paint);owner.set(appearance);
 assert.equal(owner.materialCount,2);assert.notEqual(boat.hull.material,boat.paint);assert.equal(boat.deck.material[0],boat.hull.material);
 const owned=boat.hull.material as T.MeshStandardMaterial;
 assert.equal(outOfBoat.material,boat.paint);assert(boat.paint.color.equals(baseColor));assert.equal(boat.paint.roughness,.3);
 assert.equal(owned.map,boat.map);assert.equal(owned.normalMap,boat.normal);assert.equal(owned.onBeforeCompile,boat.paint.onBeforeCompile);assert.equal(owned.customProgramCacheKey,boat.paint.customProgramCacheKey);
 assert(owned.emissive.equals(boat.paint.emissive));assert.equal(boat.hull.geometry,boat.geometry);assert.equal(boat.logo.material,boat.decal);assert.equal(boat.sharedDecal.material,boat.paint);
 assert(owned.roughness>boat.paint.roughness&&owned.roughness<=1);assert(owned.metalness>=0&&owned.metalness<boat.paint.metalness);
 const result=[...owned.color.toArray(),owned.roughness,owned.metalness];owner.set(appearance);assert.equal(boat.hull.material,owned);assert.deepEqual([...owned.color.toArray(),owned.roughness,owned.metalness],result,'repeated snapshots do not accumulate weathering');
 let disposed=0;owned.addEventListener('dispose',()=>disposed++);owner.set(null);
 assert.equal(boat.hull.material,boat.paint);assert.equal(boat.deck.material,baseMaterials);assert.equal(owner.materialCount,0);assert.equal(disposed,1);
 owner.set(null);assert.equal(disposed,1);owner.set(appearance);assert.notEqual(boat.hull.material,owned);owner.dispose();assert.equal(boat.hull.material,boat.paint);
});

test('identical room hull configurations produce identical appearance and clearing does not overwrite another owner',()=>{
 const a=vessel(),b=vessel(),left=new MaritimeHullAppearance(a.root),right=new MaritimeHullAppearance(b.root);left.set(appearance);right.set({...appearance});
 const state=(m:T.MeshStandardMaterial)=>({color:m.color.toArray(),roughness:m.roughness,metalness:m.metalness});
 assert.deepEqual(state(a.hull.material),state(b.hull.material));
 left.set({...appearance,seed:appearance.seed+1,livery:'charcoal'});assert.notDeepEqual(state(a.hull.material),state(b.hull.material));
 const replacement=new T.MeshStandardMaterial();a.hull.material=replacement;left.set(null);assert.equal(a.hull.material,replacement);
 right.dispose();assert.equal(b.hull.material,b.paint);
});

test('local finishes visibly differ, do not alter shared-room appearance, and restore original material identity',()=>{
 const a=vessel(),b=vessel(),owner=new MaritimeHullAppearance(a.root),shared=new MaritimeHullAppearance(b.root);
 const original=a.paint.color.clone();owner.setLocal(appearance);shared.set(appearance);
 assert(!a.hull.material.color.equals(b.hull.material.color));
 assert.equal(a.hull.material.map,a.map);assert.equal(a.sharedDecal.material,a.paint);
 const owned=a.hull.material;owner.setLocal({...appearance,livery:'charcoal'});
 assert.equal(a.hull.material,owned);assert(!a.hull.material.color.equals(original));
 owner.set(appearance);assert(a.hull.material.color.equals(b.hull.material.color));
 assert.equal(a.hull.material.roughness,b.hull.material.roughness);
 owner.setLocal(null);assert.equal(a.hull.material,a.paint);assert(a.paint.color.equals(original));
 shared.dispose();
});
