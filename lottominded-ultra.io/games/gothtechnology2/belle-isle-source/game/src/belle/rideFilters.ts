import './rideFilters.css';

type Fleet='All'|'Cars'|'Water'|'Air & land';
function fleetOf(label:HTMLLabelElement):Fleet{
 if(label.dataset.marine)return 'Water';
 const id=label.querySelector('input')?.value;
 return label.dataset.road||id==='cadillac'||id==='hydraulic-cadillac'?'Cars':'Air & land';
}

export function installRideFilters(setup:HTMLElement){
 const row=setup.querySelector<HTMLElement>('.ride-options')!;
 const cards=[...row.querySelectorAll<HTMLLabelElement>(':scope > label')];
 const bar=document.createElement('div');
 bar.className='ride-filters';
 bar.setAttribute('role','group');bar.setAttribute('aria-label','Filter rides');
 row.before(bar);
 const buttons=new Map<Fleet,HTMLButtonElement>();
 const filter=(fleet:Fleet)=>{
  setup.dataset.fleet=fleet;
  for(const [name,button] of buttons)button.setAttribute('aria-pressed',String(name===fleet));
  for(const card of cards)card.hidden=fleet!=='All'&&fleetOf(card)!==fleet;
  const picker=setup.closest('details');
  if(picker)picker.scrollTop=0;
  // Filtering can swap rows of equal height. Refresh only the preview view.
  row.dispatchEvent(new Event('scroll'));
 };
 for(const name of ['All','Cars','Water','Air & land'] as const){
  const button=document.createElement('button');button.type='button';
  button.textContent=name;button.onclick=()=>filter(name);
  buttons.set(name,button);bar.append(button);
 }
 filter('All');
 // Keep the inline silhouettes in place on a failed transfer. This second
 // sheet is a single request, only while the player is browsing watercraft.
 let fetching=false;
 const load=()=>{
  if(fetching||setup.classList.contains('water-ready')||!setup.closest('details[open]')||
    !cards.some(card=>card.dataset.marine&&!card.hidden))return;
  fetching=true;
  void fetch(new URL('./assets/watercraft.webp',import.meta.url)).then(async response=>{
   if(!response.ok)return;
   // A decoded image and CSS background can otherwise revalidate separately.
   const url=URL.createObjectURL(await response.blob());
   try{
    const image=new Image();image.src=url;await image.decode();
    setup.style.setProperty('--watercraft','url("'+url+'")');
    setup.classList.add('water-ready');
    // The single sheet lives as long as this reusable setup panel.
   }catch{URL.revokeObjectURL(url);}
  }).catch(()=>{}).finally(()=>{fetching=false;});
 };
 bar.addEventListener('click',load);
 // The startup controller mounts the settings under its <details> this turn.
 queueMicrotask(()=>{
  const picker=setup.closest('details');if(!picker)return;
  picker.addEventListener('toggle',()=>{
   if(picker.open)load();
   else filter('All');
  });
  if(picker.open)load();
 });
}
