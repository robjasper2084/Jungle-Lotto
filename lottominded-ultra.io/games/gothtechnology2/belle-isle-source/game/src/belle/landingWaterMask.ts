import type {ParkMap,Point} from './terrain.ts';

export type LandingWaterMap=Pick<ParkMap,'bridge'|'island'|'mainland'|'water'>;
export const LANDING_REACH=300;

/** For each texel row, store one continuous span of *fully* dry samples.
 * Narrower disjoint spans still benefit from the fragment mask. */
export type DryRiverRows={lo:Float64Array;hi:Float64Array;firstZ:number;dz:number};

export function markDryLandings(map:LandingWaterMap,pixels:Uint8Array,width:number,height:number,
                               minX:number,minZ:number,dx:number,dz:number,districtWidth:number):DryRiverRows{
 const lo=new Float64Array(height).fill(Infinity),hi=new Float64Array(height).fill(-Infinity);
 const firstZ=minZ+dz*.5,firstX=minX+dx*.5;
 const crossings:number[]=[],edges:number[]=[];
 function paint([x,z]:Point,coast:Point[],holes:Point[][]){
  if(coast.length<3)return;
  const left=Math.max(districtWidth+1,Math.ceil((x-LANDING_REACH-firstX)/dx));
  const right=Math.min(width-1,Math.floor((x+LANDING_REACH-firstX)/dx));
  const top=Math.max(0,Math.ceil((z-LANDING_REACH-firstZ)/dz));
  const bottom=Math.min(height-1,Math.floor((z+LANDING_REACH-firstZ)/dz));
  if(right<left)return;
  const spans=new Uint8Array(right-left+1);
  const column=(worldX:number)=>Math.min(spans.length,Math.max(0,Math.ceil((worldX-firstX)/dx)-left));
  // Even-odd spans at the row centre, minus every edge touched by the
  // bilinear filter's footprint. The extra margin keeps samples seaward
  // of the bank lip available for animated waves and shoreline foam.
  function scan(ring:Point[],rowZ:number,value:number){
   crossings.length=0;
   const low=rowZ-dz-.25,high=rowZ+dz+.25;
   for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    let a=ring[j],b=ring[i];
    if(a[1]>b[1]){const tmp=a;a=b;b=tmp;}
    if(a[1]>high||b[1]<low)continue;
    const slope=(b[0]-a[0])/(b[1]-a[1]||1);
    if(a[1]<=rowZ&&b[1]>rowZ)crossings.push(a[0]+(rowZ-a[1])*slope);
    const start=a[0]+Math.max(0,low-a[1])*slope,end=b[0]+Math.min(0,high-b[1])*slope;
    edges.push(column(Math.min(start,end)-dx-.25),column(Math.max(start,end)+dx+.25));
   }
   crossings.sort((a,b)=>a-b);
   for(let i=1;i<crossings.length;i+=2)spans.fill(value,column(crossings[i-1]),column(crossings[i]));
  }
  for(let row=top;row<=bottom;row++){
   const rowZ=firstZ+row*dz;
   spans.fill(0);edges.length=0;
   scan(coast,rowZ,255);
   for(const hole of holes)scan(hole,rowZ,0);
   for(let i=0;i<edges.length;i+=2)spans.fill(0,edges[i],edges[i+1]);
   const offset=row*width+left;
   for(let i=0;i<spans.length;){
    if(!spans[i]){i++;continue;}
    const start=i;
    while(i<spans.length&&spans[i])i++;
    pixels.fill(255,offset+start,offset+i);
    const a=firstX+(left+start)*dx,b=firstX+(left+i-1)*dx;
    if(b-a>hi[row]-lo[row]){lo[row]=a;hi[row]=b;}
   }
  }
 }
 paint(map.bridge.a,map.mainland,[]);
 paint(map.bridge.b,map.island,map.water.map(w=>w.points));
 return {lo,hi,firstZ,dz};
}
