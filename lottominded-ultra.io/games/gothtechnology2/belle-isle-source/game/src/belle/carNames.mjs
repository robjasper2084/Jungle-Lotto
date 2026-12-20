export const isPatrol=id=>id==='patrol'||id==='patrol-mustang';
export const styles={
 patrol:['Detroit Police Mustang Mach-E GT',0x0d1829,0xd9eafa],
 'patrol-mustang':['Detroit Police Mustang GT',0x131a23,0xf9fbff],
 chrysler:['300C · Pearl',0xe7dfd1,0xc2c9d2],
 'chrysler-blue':['300C · Midnight',0x174479,0xd8e4ed],
 'chrysler-red':['300 Sport · Ruby Red',0xa61126,0x495462],
 'chrysler-gold':['300 Touring · Bronze',0xb67d44,0xe9c78e],
 'chrysler-black':['300 Sport · Onyx Black',0x171d29,0x8591a2],
}
export const carNames=Object.fromEntries(Object.entries(styles).map(([id,v])=>[id,isPatrol(id)?v[0]:'Chrysler '+v[0]]));
export const driverChoices=['chrysler-black','patrol','patrol-mustang'];
export const roadId=k=>typeof k==='string'&&Object.hasOwn(styles,k);
export const station={x:1223,z:709.05,heading:-1.89};
export function roadStart(i=0){
 const heading=Math.atan2(338.97,612.26),s=130-i*11;
 return {x:94.62+s*Math.sin(heading)-2*Math.cos(heading),z:161.41+s*Math.cos(heading)+2*Math.sin(heading),heading}
}
