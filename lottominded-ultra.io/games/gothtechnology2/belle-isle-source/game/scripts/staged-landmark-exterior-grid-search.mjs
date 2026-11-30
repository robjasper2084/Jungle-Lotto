/** Preserve the original unweighted BFS graph and discovery order. Among
 * parents at the same shortest depth, prefer a prefix with fewer direction
 * changes. FIFO layers finish these ties before a child is expanded. This is
 * a local preference, not a globally minimum-turn or shortest-distance claim.
 * Original ground, rejected-edge and conservative-corner decisions are inputs;
 * all subsequent original body, stopping and candidate checks still apply. */
export function searchFewTurnExteriorGrid({points,width,first,ground,blocked,conservativeCorners}){
 const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
 const parent=new Int32Array(points.length).fill(-1),depth=new Int32Array(points.length).fill(-1),turns=new Int32Array(points.length).fill(2147483647),queue=[first];
 parent[first]=first;depth[first]=0;turns[first]=0;
 for(let j=0;j<queue.length;j++){
  const current=queue[j],x=current%width,z=Math.floor(current/width),neighbours=[];
  for(const ox of[-1,0,1])for(const oz of[-1,0,1])if((ox||oz)&&x+ox>=0&&x+ox<width&&z+oz>=0&&z+oz<width){
   if(conservativeCorners&&ox&&oz&&(!ground[current+ox].walkable||!ground[current+oz*width].walkable))continue;
   neighbours.push(current+ox+oz*width);
  }
  for(const next of neighbours){
   if(next<0||!ground[next].walkable||blocked.has(edgeKey(current,next)))continue;
   const nextDepth=depth[current]+1,nextTurns=turns[current]+Number(current!==first&&next-current!==current-parent[current]);
   if(parent[next]>=0){
    if(depth[next]===nextDepth&&nextTurns<turns[next]){parent[next]=current;turns[next]=nextTurns;}
    continue;
   }
   parent[next]=current;depth[next]=nextDepth;turns[next]=nextTurns;queue.push(next);
  }
 }
 return{parent,queue,depth,turns};
}
