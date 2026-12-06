/** Select the late bridge spans and island landing from the authored map.
 * Native ride reports locate repeatable stalls in this region. Preserve the
 * launch lane's lateral offset, bounded to the central half of the deck.
 * This is a loading-screen view plan, not a ride route or physics change.
 */
export function bridgeGameplayWarmupPlan(a:readonly number[],b:readonly number[],launch:readonly number[],width:number){
 const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
 if(!Number.isFinite(length)||length<=0||!Number.isFinite(width)||width<=0||!Number.isFinite(launch[0])||!Number.isFinite(launch[1]))throw Error('Invalid bridge preparation geometry');
 const heading=Math.atan2(dx,dz),nx=dz/length,nz=-dx/length;
 const offset=Math.max(-width/4,Math.min(width/4,(launch[0]-a[0])*nx+(launch[1]-a[1])*nz));
 return [.76,.895,.91,1+18/length].map(fraction=>({
  x:a[0]+dx*fraction+offset*nx,z:a[1]+dz*fraction+offset*nz,heading
 }));
}
