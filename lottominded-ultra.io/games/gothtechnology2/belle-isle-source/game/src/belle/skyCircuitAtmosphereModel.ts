/** Cosmetic-only limits. These are resource ceilings, not measured frame rates. */
export const SKY_CIRCUIT_ATMOSPHERE_BUDGET=Object.freeze({
 spectators:96,platforms:6,racers:6,leadPack:3,engineInstances:12,debris:32,
 routeGates:128,beacons:12,advertisements:4,drawCalls:8,geometries:8,materials:7,
 textures:1,textureBytes:512*256*4,triangles:984,
 crowdDistance:120,engineDistance:90,debrisDistance:70,beaconDistance:115,advertisementDistance:125,
});

export type SkyCircuitPoint={x:number;y:number;z:number};
export type SkyCircuitStart=SkyCircuitPoint&{heading:number;radius?:number};
export type SkyCircuitRacer=SkyCircuitPoint&{id:string;heading:number;speed:number;place:number};
export type SkyCircuitAudioPreferences={enabled:boolean;unlocked:boolean;volume:number};
export type SkyCircuitAtmosphereFrame={
 clock:number;active:boolean;paused:boolean;reducedMotion:boolean;
 camera:SkyCircuitPoint&{heading?:number};
 /** Real participants only; place is the current race placing, never a cosmetic rank. */
 racers:readonly SkyCircuitRacer[];
 audio:SkyCircuitAudioPreferences;
};
export type SkyCircuitAudioFrame={engineWash:number;enginePan:number;cheer:number};
export const skyClamp=(v:number,low:number,high:number)=>Math.max(low,Math.min(high,v));
export const skyPointFinite=(p:SkyCircuitPoint)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);

/** Original tiny bitmap lettering keeps functional route labels self-contained. */
const FONT:Readonly<Record<string,readonly number[]>>={
 '0':[14,17,19,21,25,17,14],'1':[4,12,4,4,4,4,14],'2':[14,17,1,2,4,8,31],
 '3':[30,1,1,14,1,1,30],'4':[2,6,10,18,31,2,2],'5':[31,16,16,30,1,1,30],
 '6':[14,16,16,30,17,17,14],'7':[31,1,2,4,8,8,8],'8':[14,17,17,14,17,17,14],
 '9':[14,17,17,15,1,1,14],A:[14,17,17,31,17,17,17],B:[30,17,17,30,17,17,30],
 C:[14,17,16,16,16,17,14],D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],
 F:[31,16,16,30,16,16,16],G:[14,17,16,23,17,17,15],H:[17,17,17,31,17,17,17],
 I:[14,4,4,4,4,4,14],J:[7,2,2,2,18,18,12],K:[17,18,20,24,20,18,17],
 L:[16,16,16,16,16,16,31],M:[17,27,21,21,17,17,17],N:[17,25,21,19,17,17,17],
 O:[14,17,17,17,17,17,14],P:[30,17,17,30,16,16,16],Q:[14,17,17,17,21,18,13],
 R:[30,17,17,30,20,18,17],S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],
 U:[17,17,17,17,17,17,14],V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,21,10],
 X:[17,17,10,4,10,17,17],Y:[17,17,10,4,4,4,4],Z:[31,1,2,4,8,16,31],
};
export const SKY_CIRCUIT_AD_LABELS=Object.freeze(['DIGITAL STATIC','SKY CIRCUIT','DETROIT 2084'] as const);

/** One 0.5 MiB atlas, created once. No network fonts, external ads, or canvas dependency. */
export function createSkyCircuitSignPixels(){
 const width=512,height=256,data=new Uint8Array(width*height*4);
 const text=(value:string,x:number,y:number,w:number,h:number,scale:number)=>{
  const startX=x+Math.floor((w-(value.length*6-1)*scale)/2),startY=y+Math.floor((h-7*scale)/2);
  for(let i=0;i<value.length;i++){
   const rows=FONT[value[i]];if(!rows)continue;
   for(let row=0;row<7;row++)for(let col=0;col<5;col++)if(rows[row]&(1<<(4-col)))
    for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){
     const px=startX+i*6*scale+col*scale+dx,py=startY+row*scale+dy;
     // The texture is uploaded bottom-up, so ordinary plane UVs read upright.
     const at=((height-1-py)*width+px)*4;data[at]=data[at+1]=data[at+2]=data[at+3]=255;
    }
  }
 };
 for(let i=0;i<128;i++){const label=String(i+1).padStart(2,'0');text(label,(i%16)*32,Math.floor(i/16)*16,32,16,label.length===2?2:1);}
 for(let i=0;i<SKY_CIRCUIT_AD_LABELS.length;i++)text(SKY_CIRCUIT_AD_LABELS[i],0,128+i*32,512,32,3);
 return {width,height,data};
}

/** Fill a caller-owned vec4 with an atlas rectangle; labels 0..127, ads 128..130. */
export function skyCircuitSignRect(index:number,out:Float32Array,offset=0){
 if(!Number.isInteger(index)||index<0||index>130)throw new RangeError('Unknown Sky Circuit sign');
 const ad=index>=128,x=ad?0:index%16*32,y=ad?128+(index-128)*32:Math.floor(index/16)*16,w=ad?512:32,h=ad?32:16;
 out[offset]=x/512;out[offset+1]=1-(y+h)/256;out[offset+2]=w/512;out[offset+3]=h/256;
}
