import type {ParkTerrain} from './terrain.ts';

// Fictional swimming shelf. Keep swimmer, dog and visible riverbed on the
// same profile without changing any navigation or surveyed dive clearance.
export function swimDepth(terrain:Pick<ParkTerrain,'beaches'>,x:number,z:number):number {
 let nearest=25**2;
 for(const beach of terrain.beaches){
  if(x<beach.minX-25||x>beach.maxX+25||z<beach.minZ-25||z>beach.maxZ+25)continue;
  for(const {a,b} of beach.waterside){
   const dx=b[0]-a[0],dz=b[1]-a[1],px=x-a[0],pz=z-a[1];
   const f=Math.max(0,Math.min(1,(px*dx+pz*dz)/Math.max(1e-8,dx*dx+dz*dz)));
   nearest=Math.min(nearest,(px-f*dx)**2+(pz-f*dz)**2);
  }
 }
 return Math.min(5.5,.06+.22*Math.sqrt(nearest));
}
