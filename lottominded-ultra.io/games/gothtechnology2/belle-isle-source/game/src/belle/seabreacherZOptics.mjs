// Artistic freshwater optics for the fictional game; not measured water chemistry.
export const Z_OPTICS=Object.freeze({absorption:Object.freeze([.19,.085,.035]),surfaceIOR:1.333,glassIOR:1.46,shadowSize:2048,anisotropy:16,maxWake:.035});
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
export function waterOptics(depth){
 const d=clamp(Number.isFinite(depth)?depth:0,0,60),blend=1-Math.exp(-d*.17);
 return {depth:d,blend,fogDensity:.045+.065*blend,transmittance:Z_OPTICS.absorption.map(k=>Math.exp(-k*d))};
}
export function cinematic4K(width,height,limits){
 if(![width,height,limits?.maxTextureSize,limits?.maxRenderbufferSize].every(Number.isFinite)||width<=0||height<=0)throw Error('Invalid output or GPU limit');
 const [w,h]=height>width?[2160,3840]:[3840,2160];
 if(Math.min(limits.maxTextureSize,limits.maxRenderbufferSize)<3840||limits.halfFloatColor!==true)throw Error('4K HDR review unavailable on this GPU; no silent resolution downgrade');
 const a=width/height,b=w/h;
 return {width:w,height:h,fitX:Math.min(1,b/a),fitY:Math.min(1,a/b)};
}
export function filterLimit(max){if(!Number.isFinite(max)||max<1)return 1;return Math.min(16,Math.floor(max));}
export function wakeStrength(speed,depth){
 if(!Number.isFinite(speed)||!Number.isFinite(depth)||depth<0)return 0;
 return Z_OPTICS.maxWake*clamp(Math.abs(speed)/4,0,1)*Math.exp(-depth*.75);
}
export function particleVolume({minX,maxX,minZ,maxZ,minimumDepth}){
 if(![minX,maxX,minZ,maxZ,minimumDepth].every(Number.isFinite)||maxX-minX<1||maxZ-minZ<1||minimumDepth<1)return null;
 return {minX:minX+.25,maxX:maxX-.25,minZ:minZ+.25,maxZ:maxZ-.25,minY:-minimumDepth+.30,maxY:-.30};
}
