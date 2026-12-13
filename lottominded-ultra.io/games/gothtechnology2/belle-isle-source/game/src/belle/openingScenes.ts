import './openingScenes.css';

export function installOpeningScenes(screen:HTMLElement){
 const query=new URLSearchParams(location.search);
 if(query.has('water-check')||query.has('scenic')||screen.querySelector('#opening-view'))return;
 const next=screen.querySelector<HTMLButtonElement>('#startup-next')!;
 const locationPanel=screen.querySelector<HTMLElement>('.cinema-location')!;
 const caption=document.createElement('span');caption.className='opening-caption';
 caption.textContent='Belle Isle Park';
 const select=document.createElement('select');
 select.id='opening-view';select.setAttribute('aria-label','Opening background');
 select.add(new Option('From Above','above'));
 select.add(new Option('3D flyover','live'));
 let preferred='';
 try{preferred=localStorage.getItem('belle-opening-view')??'';}catch{}
 // Older saved scenes and links fall back to the aerial view.
 select.value=(query.get('opening')||preferred)==='live'?'live':'above';
 const layer=document.createElement('div');layer.className='opening-landscapes';layer.setAttribute('aria-hidden','true');
 screen.prepend(layer);next.before(select);locationPanel.append(caption);
 const photo=document.createElement('div');photo.className='opening-photo above';
 const image=new Image();image.alt='';image.fetchPriority='low';
 photo.append(image);
 for(let i=0;i<6;i++){
  const bird=document.createElement('i');
  bird.style.left=(54+i*3)+'%';bird.style.top=(16+(i*13)%11)+'%';
  bird.style.animationDelay=(-i*.91)+'s';
  photo.append(bird);
 }
 let pending:Promise<void>|undefined;
 async function apply(){
  if(select.value==='live'){
   photo.classList.remove('present');
   delete screen.dataset.landscape;
   next.title='Next flyover view';
   return;
  }
  if(!pending){
   image.src=new URL('./assets/from-above.webp',import.meta.url).href;
   pending=image.decode();
  }
  try{await pending;}catch{
   pending=undefined;select.value='live';void apply();return;
  }
  if(select.value!=='above')return;
  if(!photo.parentNode)layer.append(photo);
  photo.classList.add('present');screen.dataset.landscape='above';
  next.title='Show 3D flyover';
 }
 function changeView(){
  void apply();
  try{localStorage.setItem('belle-opening-view',select.value);}catch{}
 }
 select.onchange=()=>{changeView();if(select.value==='live')next.click();};
 next.addEventListener('click',()=>{
  if(select.value==='above'){select.value='live';changeView();}
 },true);
 void apply();
}
