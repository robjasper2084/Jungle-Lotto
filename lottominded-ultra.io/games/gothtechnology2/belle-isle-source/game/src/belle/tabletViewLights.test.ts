import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,type WebGLRenderer} from 'three';
import {TabletViewLights} from './tabletViewLights.ts';
class Block {
 calls=0;
 id='directionalLights';
 seq=[{seq:[{type:0x8b51}]}];
 fail=false;
 setValue(_gl:unknown,_data:unknown,_textures:unknown){this.calls++;if(this.fail)throw Error('upload');}
}
function setup(){
 const a=new Block(),b=new Block(),gl={},data=[{}],textures={};
 const mock={info:{render:{frame:0}},xr:{isPresenting:false},target:null as object|null,
  getRenderTarget(){return this.target;},draw:()=>{},render(){this.info.render.frame++;this.draw();}};
 const view=new TabletViewLights(mock as unknown as WebGLRenderer,new Scene(),new PerspectiveCamera());
 for(const n of [a,b])view.observe({directionalLights:n});
 const draw=(node=a,values=data)=>node.setValue(gl,values,textures);
 return {a,b,view,mock,draw};
}
test('iPad light blocks are local to one program and screen view',()=>{
 const {a,b,view,mock,draw}=setup();
 mock.draw=()=>{draw();draw(b);draw();draw(b);};
 view.render();view.render();
 assert.equal(a.calls,2);assert.equal(b.calls,2);
 draw();draw();assert.equal(a.calls,4);
 view.reset();assert.equal(Object.hasOwn(a,'setValue'),false);
 view.render();assert.equal(a.calls,6);
});
test('new record arrays, mirrors, nested views and XR always get the original walk',()=>{
 const {a,view,mock,draw}=setup();
 mock.draw=()=>{draw();draw(a,[{}]);draw();mock.target={};draw();draw();mock.target=null;
  draw();mock.info.render.frame++;draw();draw();};
 view.render();assert.equal(a.calls,8);
 mock.draw=()=>{draw();draw();};
 mock.xr.isPresenting=true;view.render();assert.equal(a.calls,10);
 mock.xr.isPresenting=false;mock.target={};view.render();assert.equal(a.calls,12);
});
test('failed draws are never reused and an exception closes the view',()=>{
 const {a,view,mock,draw}=setup();
 mock.draw=()=>{a.fail=true;assert.throws(()=>draw(),/upload/);a.fail=false;draw();throw Error('view');};
 assert.throws(()=>view.render(),/view/);draw();draw();assert.equal(a.calls,4);
});
test('no texture slots, foreign uniform kinds or third party setters are changed',()=>{
 const {view,a}=setup();
 const sampler=new Block();sampler.seq[0].seq[0].type=0x8b5e;
 const other=new Block();other.id='directionalShadowMap';
 view.observe({directionalLights:sampler,directionalShadowMap:other});
 assert.equal(Object.hasOwn(sampler,'setValue'),false);assert.equal(Object.hasOwn(other,'setValue'),false);
 const external=()=>{};a.setValue=external;view.reset();assert.equal(a.setValue,external);
});
