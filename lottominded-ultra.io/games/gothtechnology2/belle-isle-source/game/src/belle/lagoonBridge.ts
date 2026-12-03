import type {ParkMap,Point} from './terrain.ts';
export type LagoonBridge={id:string;a:Point;b:Point;width:number;floor:number;railHeight:number;rails?:{a:Point;b:Point}[];bounds?:{minX:number;maxX:number;minZ:number;maxZ:number}};
export function lagoonBridges(map:ParkMap):LagoonBridge[]{return map.roads.filter(r=>r.id==='515099309').map(r=>({id:r.id,a:r.points[0],b:r.points.at(-1)!,width:r.width,floor:2.04,railHeight:1.05})).map(prepareLagoonRails);}
export function bridgeRailSegments(bridge:LagoonBridge){if(bridge.rails)return bridge.rails;const dx=bridge.b[0]-bridge.a[0],dz=bridge.b[1]-bridge.a[1],len=Math.hypot(dx,dz),nx=dz/len,nz=-dx/len;return[-1,1].map(side=>{const offset=side*(bridge.width/2-.04);return{a:[bridge.a[0]+nx*offset,bridge.a[1]+nz*offset] as Point,b:[bridge.b[0]+nx*offset,bridge.b[1]+nz*offset] as Point};});}
/** Collision geometry is fixed when the island is constructed. Derive bounds
 * from the rendered rail endpoints, including custom corner joins. */
export function prepareLagoonRails(bridge:LagoonBridge):LagoonBridge{
  const rails=bridgeRailSegments(bridge);
  const xs=rails.flatMap(r=>[r.a[0],r.b[0]]),zs=rails.flatMap(r=>[r.a[1],r.b[1]]);
  return {...bridge,rails,bounds:{minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)}};
}
const distance=(x:number,z:number,a:Point,b:Point)=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);};
export function lagoonBridgeBlocked(bridges:LagoonBridge[],x:number,z:number,margin=0){const pad=.045+margin;
 return bridges.some(b=>{
   const box=b.bounds;
   if(box&&(x<box.minX-pad||x>box.maxX+pad||z<box.minZ-pad||z>box.maxZ+pad))return false;
   return bridgeRailSegments(b).some(r=>distance(x,z,r.a,r.b)<pad);
 });}
export function lagoonBridgeRay(bridges:LagoonBridge[],o:{x:number;y:number;z:number},d:{x:number;y:number;z:number},max:number,half:number){let hit=max+1;
 const endX=o.x+d.x*max,endZ=o.z+d.z*max;
 // A rotated rail slab extends in both local axes by the ray radius.
 const pad=Math.SQRT2*(half+.045)+1e-8;
 const minX=Math.min(o.x,endX)-pad,maxX=Math.max(o.x,endX)+pad;
 const minZ=Math.min(o.z,endZ)-pad,maxZ=Math.max(o.z,endZ)+pad;
 for(const bridge of bridges){
   const box=bridge.bounds;
   if(box&&(maxX<box.minX||minX>box.maxX||maxZ<box.minZ||minZ>box.maxZ))continue;
   for(const rail of bridgeRailSegments(bridge)){const dx=rail.b[0]-rail.a[0],dz=rail.b[1]-rail.a[1],len=Math.hypot(dx,dz),ux=dx/len,uz=dz/len,px=o.x-(rail.a[0]+rail.b[0])/2,pz=o.z-(rail.a[1]+rail.b[1])/2;let lo=0,hi=max;for(const [p,v,a,b]of [[px*ux+pz*uz,d.x*ux+d.z*uz,-len/2-half,len/2+half],[-px*uz+pz*ux,-d.x*uz+d.z*ux,-.045-half,.045+half],[o.y,d.y,bridge.floor,bridge.floor+bridge.railHeight]]){if(Math.abs(v)<1e-8){if(p<a||p>b){lo=max+1;break;}}else{const q=(a-p)/v,t=(b-p)/v;lo=Math.max(lo,Math.min(q,t));hi=Math.min(hi,Math.max(q,t));}}if(lo<=hi&&lo<hit)hit=lo;}}return hit<=max?hit:null;}
