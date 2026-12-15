import * as T from 'three';

// Match only the authored wrap materials. Preserve the existing helm,
// seat, glazing, navigation lights, display and motion controls.
const finishes=new Map([
 ['2084 crimson marine paint',new URL('./hulls/offshore.webp',import.meta.url).href],
 ['Garnet hull wrap',new URL('./hulls/garnet.webp',import.meta.url).href]
]);
const paint=new Map<string,T.Texture>();
function texture(url:string,channel=0){
 const key=url+'#'+channel;
 let map=paint.get(key);
 if(!map){
  map=new T.TextureLoader().load(url);
  map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=8;map.channel=channel;
  paint.set(key,map);
 }
 return map;
}
export function fitRiverFinish<TModel extends T.Object3D>(group:TModel):TModel{
 for(const name of ['Decal_Ghoulies_Bow','Decal_Ghoulies_Stern']){
  const decal=group.getObjectByName(name);if(decal)decal.visible=false;
 }
 if(typeof document==='undefined'||!document.createElementNS)return group;
 group.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   const url=finishes.get(m.name);
   if(!url||m.map||!(m instanceof T.MeshStandardMaterial))continue;
   m.map=texture(url);
   if(m.name==='2084 crimson marine paint'){m.color.set(0xffffff);m.emissive.set(0);}
   m.needsUpdate=true;
  }
 });
 return group;
}
const racing=new URL('./hulls/ghoulies.webp',import.meta.url).href;
const bow=new URL('./hulls/ghoulies-original.jpg',import.meta.url).href;
const shades=new Map<string,number>([
 ['2084 crimson marine paint',0xffffff],['2084 matte carbon fiber',0x101a18],
 ['2084 red accent paint',0xede814],['Pearl white marine gelcoat',0x1e282b],
 ['Ghoulies original deck art',0xffffff],['Ghoulies stern lettering',0xffffff]
]);
// Change only local finish bindings. Shared-race weather can continue to clone and restore them.
export function offshoreWrap(root:T.Object3D){
 let current=false;
 const changes:Array<{mesh:T.Mesh;stock:T.MeshStandardMaterial;custom:T.MeshStandardMaterial}>=[];
 const original=root.getObjectByName('LottoMind_2084_Decals');
 const extra=['Decal_Ghoulies_Bow','Decal_Ghoulies_Stern'].map(n=>root.getObjectByName(n));
 function set(enable:boolean,restore:()=>void=()=>{}){
  if(current===enable)return;
  restore();
  if(enable&&!changes.length)root.traverse(mesh=>{
   if(!(mesh instanceof T.Mesh)||!(mesh.material instanceof T.MeshStandardMaterial))return;
   const stock=mesh.material,color=shades.get(stock.name);if(color===undefined)return;
   const custom=stock.clone();custom.color.set(color);
   custom.onBeforeCompile=stock.onBeforeCompile;custom.customProgramCacheKey=stock.customProgramCacheKey;
   if(typeof document!=='undefined'&&typeof document.createElementNS==='function'){
    if(stock.name==='2084 crimson marine paint')custom.map=texture(racing,1);
    if(stock.name==='Ghoulies original deck art')custom.map=texture(bow);
    if(stock.name==='Ghoulies stern lettering')custom.map=texture(racing);
   }
   changes.push({mesh,stock,custom});
  });
  for(const item of changes)item.mesh.material=enable?item.custom:item.stock;
  if(original)original.visible=!enable;
  for(const o of extra)if(o)o.visible=enable;
  current=enable;
 }
 return {set,dispose(){set(false);for(const {custom} of changes)custom.dispose();changes.length=0;}};
}

