import {inside,segment,type ParkMap,type Point} from './terrain.ts';

type Road=ParkMap['roads'][number];
type Approach={road:Road;point:Point;dx:number;dz:number};
type Place=(x:number,z:number,yaw:number)=>boolean;

// A mapped stop has priority. On the island, reconstruct stops on the terminating
// arm of unsignalled T junctions; never stop a through road or an outgoing lane.
export function placeStopSigns(map:ParkMap,place:Place){
  const roads=map.roads.filter(r=>!r.foot&&!r.bridge&&r.highway!=='corridor');
  const nodes=new Map<string,Approach[]>();
  for(const road of roads)for(let i=0;i<road.points.length;i++){
    const point=road.points[i],key=point.join(',');
    const arms=nodes.get(key)??[];
    for(const delta of [-1,1]){
      const other=road.points[i+delta];
      if(!other)continue;
      const dx=point[0]-other[0],dz=point[1]-other[1],length=Math.hypot(dx,dz);
      if(length>.05)arms.push({road,point,dx:dx/length,dz:dz/length});
    }
    nodes.set(key,arms);
  }
  function post(a:Approach,setback:number){
    const {road,point,dx,dz}=a;
    for(const back of [setback,setback+2,setback+4,setback+7,setback+10])for(const extra of [1.4,2.4,3.5,4.5,5]){
      const side=road.width/2+extra;
      if(place(point[0]-dx*back-dz*side,point[1]-dz*back+dx*side,Math.atan2(-dx,-dz)))return true;
    }
    return false;
  }
  for(const n of map.traffic??[]){
    if(n.kind!=='stop')continue;
    let best:{d:number;a:Approach}|undefined;
    for(const road of roads)for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i];
      const dir=n.direction==='backward'||(!n.direction&&Number(road.oneway)===-1)?-1:1;
      if((dir===1?a:b).every((v,j)=>v===n.p[j]))continue;
      const d=segment(...n.p,a,b).d;
      if(d>2||(best&&best.d<=d))continue;
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(!len)continue;
      best={d,a:{point:n.p,road,dx:dir*dx/len,dz:dir*dz/len}};
    }
    if(best)post(best.a,1);
  }
  for(const arms of nodes.values()){
    if(arms.length!==3)continue;
    const p=arms[0].point;
    if(!inside(...p,map.island)||(map.traffic??[]).some(n=>n.kind!=='crossing'&&Math.hypot(p[0]-n.p[0],p[1]-n.p[1])<25))continue;
    for(let i=0;i<3;i++){
      const a=arms[i],b=arms[(i+1)%3],c=arms[(i+2)%3];
      if(b.dx*c.dx+b.dz*c.dz>-.85||Math.abs(a.dx*b.dx+a.dz*b.dz)>.75)continue;
      if(b.road.highway==='service'&&c.road.highway==='service')continue;
      const starts=a.road.points[0]===p,ends=a.road.points.at(-1)===p;
      if(!starts&&!ends||Number(a.road.oneway)===1&&starts||Number(a.road.oneway)===-1&&ends)continue;
      post(a,Math.max(b.road.width,c.road.width)*.5+2);
      break;
    }
  }
}
