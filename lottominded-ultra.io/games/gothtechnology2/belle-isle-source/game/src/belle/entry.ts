// Paint the lightweight, styled opening before parsing the island's large
// simulation, mesh, WebGL, weather and UI modules. No additional GPU context.
import './style.css';
import './startup.css';
import {startupScreen} from './startup.ts';

function openIsland(){
 // Install the real controls and begin decoding the sheet before downloading
 // Three and the world. The live preview factory arrives with the island.
 const startup=startupScreen();
 const startRuntime=()=>{
  void import('./main.ts').catch(error=>{
   console.error('Belle Isle game bundle could not load',error);
   startup.error('Game download could not finish. Check your connection and retry.');
  });
 };
 if(document.hidden){
  // Hidden tabs can suspend animation frames. Never strand boot behind rAF.
  setTimeout(startRuntime,0);
 }else{
  requestAnimationFrame(()=>requestAnimationFrame(startRuntime));
 }
}

try{openIsland();}catch(error){
 // The static retry control also works if menu initialization itself fails.
 console.error('Belle Isle opening screen could not load',error);
 const screen=document.getElementById('welcome'),loading=document.getElementById('loading');
 const start=document.getElementById('start') as HTMLButtonElement|null;
 if(screen)screen.dataset.state='error';
 if(loading)loading.textContent='The opening screen could not load.';
 if(start){start.textContent='Try again';start.disabled=false;start.onclick=()=>location.reload();}
}
