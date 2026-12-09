export async function installBridgePlate(){
 const plate=new Image();
 const url=new URL(import.meta.env.VITE_REEL_BASE+'bridge.png',document.baseURI);
 const blob=await (await fetch(url)).blob();
 plate.src=URL.createObjectURL(blob);
 await plate.decode();
 document.body.style.setProperty('--belle-cover',`url("${plate.src}")`);
}
