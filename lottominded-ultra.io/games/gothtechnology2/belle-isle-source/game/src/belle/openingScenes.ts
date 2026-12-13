import './openingScenes.css';

const views={
 above:{title:'From Above',caption:'Belle Isle Park',src:new URL('./assets/from-above.webp',import.meta.url).href},
 bloom:{title:'In Bloom',caption:'Belle Isle Conservatory',src:new URL('./assets/in-bloom.webp',import.meta.url).href}
};
type View=keyof typeof views;

export function installOpeningScenes(screen:HTMLElement){
 const query=new URLSearchParams(location.search);
 if(query.has('water-check')||query.has('scenic')||screen.querySelector('#opening-view'))return;
 const next=screen.querySelector<HTMLButtonElement>('#startup-next')!;
 const locationPanel=screen.querySelector<HTMLElement>('.cinema-location')!;
 const caption=document.createElement('span');caption.className='opening-caption';
 const select=document.createElement('select');
 select.id='opening-view';select.setAttribute('aria-label','Opening background');
 for(const [id,name] of [['pair','Both views'],['above',views.above.title],['bloom',views.bloom.title],['live','3D flyover']]){
  select.add(new Option(name,id));
 }
 let preferred='';
 try{preferred=localStorage.getItem('belle-opening-view')??'';}catch{}
 const choice=query.get('opening')||preferred;
 select.value=['above','bloom','live'].includes(choice)?choice:'pair';
 const layer=document.createElement('div');layer.className='opening-landscapes';layer.setAttribute('aria-hidden','true');
 const clock=document.createElement('i');clock.className='opening-clock';layer.append(clock);
 screen.prepend(layer);next.before(select);locationPanel.append(caption);
 const pictures=new Map<View,Promise<HTMLElement>>();
 function load(key:View){
  const prior=pictures.get(key);
  if(prior)return prior;
  const node=document.createElement('div');node.className='opening-photo '+key;
  const image=new Image();image.alt='';image.fetchPriority='low';image.src=views[key].src;
  node.append(image);
  // Small motion layers use transforms only. The landscape itself stays still.
  const count=key==='above'?6:18;
  for(let i=0;i<count;i++){
   const dot=document.createElement('i');
   dot.style.left=(key==='above'?54+i*3:(i*37)%100)+'%';
   dot.style.top=(key==='above'?16+(i*13)%11:(i*47)%90)+'%';
   dot.style.animationDelay=(-i*.91)+'s';
   node.append(dot);
  }
  const result=image.decode().then(()=>{layer.append(node);return node;});
  pictures.set(key,result);
  return result;
 }
 let current:View|undefined,revision=0;
 const live=()=>{
  ++revision;current=undefined;
  layer.querySelector('.present')?.classList.remove('present');
  delete screen.dataset.landscape;
  next.title='Next flyover view';
 };
 async function show(key:View){
  const request=++revision;
  try{
   const node=await load(key);
   if(request!==revision)return;
   layer.querySelector('.present')?.classList.remove('present');
   node.classList.add('present');
   current=key;screen.dataset.landscape=key;
   caption.textContent=views[key].caption;
   next.title='Switch island scene';
  }catch{
   pictures.delete(key);
   if(request!==revision)return;
   if(current){select.value=current;layer.classList.remove('cycling');}
   else{select.value='live';live();}
  }
 }
 function apply(){
  layer.classList.toggle('cycling',select.value==='pair');
  if(select.value==='live'){live();return;}
  void show(select.value==='bloom'?'bloom':'above');
 }
 function remember(){
  try{localStorage.setItem('belle-opening-view',select.value);}catch{}
 }
 select.onchange=()=>{apply();remember();if(select.value==='live')next.click();};
 function advance(){void show(current==='above'?'bloom':'above');}
 clock.onanimationiteration=()=>{if(select.value==='pair'&&current&&!screen.hidden)advance();};
 next.addEventListener('click',e=>{
  if(select.value==='live')return;
  e.stopImmediatePropagation();
  if(select.value!=='pair'){select.value=current==='above'?'bloom':'above';remember();}
  advance();
 },true);
 apply();
}
