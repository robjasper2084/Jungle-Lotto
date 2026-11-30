/** Preferred Conservatory desktop route ordering. Every original otherwise-legal neighbor remains.
 * Order paths by known corner crossings, then hop count; equal-cost parents
 * retain C4's local fewer-turn preference. This does not minimize global turns.
 * All terrain/body/stopping acceptance remains in the unmodified C4 caller. */
export function searchNonpruningFewTurnExteriorGrid({points,width,first,ground,blocked}){
 const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
 const parent=new Int32Array(points.length).fill(-1),depth=new Int32Array(points.length).fill(-1),turns=new Int32Array(points.length).fill(2147483647),corners=new Int32Array(points.length).fill(2147483647),closed=new Uint8Array(points.length),queue=[],heap=[];
 let order=0;
 const less=(a,b)=>a.corners<b.corners||a.corners===b.corners&&(a.depth<b.depth||a.depth===b.depth&&a.order<b.order);
 const push=entry=>{heap.push(entry);let i=heap.length-1;while(i){const p=(i-1)>>1;if(!less(heap[i],heap[p]))break;[heap[i],heap[p]]=[heap[p],heap[i]];i=p;}};
 const pop=()=>{const answer=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){const a=i*2+1,b=a+1;if(a>=heap.length)break;const child=b<heap.length&&less(heap[b],heap[a])?b:a;if(!less(heap[child],heap[i]))break;[heap[child],heap[i]]=[heap[i],heap[child]];i=child;}}return answer;};
 parent[first]=first;depth[first]=0;turns[first]=0;corners[first]=0;push({i:first,corners:0,depth:0,order:order++});
 while(heap.length){
  const entry=pop(),current=entry.i;
  if(closed[current]||entry.corners!==corners[current]||entry.depth!==depth[current])continue;
  closed[current]=1;queue.push(current);
  const x=current%width,z=Math.floor(current/width);
  for(const ox of[-1,0,1])for(const oz of[-1,0,1]){
   if(!(ox||oz)||x+ox<0||x+ox>=width||z+oz<0||z+oz>=width)continue;
   const next=current+ox+oz*width;
   if(!ground[next].walkable||blocked.has(edgeKey(current,next))||closed[next])continue;
   const nextCorners=corners[current]+Number(Boolean(ox&&oz&&(!ground[current+ox].walkable||!ground[current+oz*width].walkable)));
   const nextDepth=depth[current]+1,nextTurns=turns[current]+Number(current!==first&&next-current!==current-parent[current]);
   const better=nextCorners<corners[next]||nextCorners===corners[next]&&nextDepth<depth[next];
   if(!better){if(nextCorners===corners[next]&&nextDepth===depth[next]&&nextTurns<turns[next]){parent[next]=current;turns[next]=nextTurns;}continue;}
   parent[next]=current;corners[next]=nextCorners;depth[next]=nextDepth;turns[next]=nextTurns;push({i:next,corners:nextCorners,depth:nextDepth,order:order++});
  }
 }
 return{parent,queue,depth,turns,corners};
}
