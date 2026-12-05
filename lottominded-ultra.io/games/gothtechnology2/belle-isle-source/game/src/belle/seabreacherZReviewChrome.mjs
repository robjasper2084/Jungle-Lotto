// Scoped review-only presentation. Keeps original modal/inert/focus semantics.
// No scene, graphics-quality, camera, physics or ordinary ride changes.
export function installSeabreacherReviewChrome(dialog){
 if(!['seabreacher-review','seabreacher-geographic-review'].includes(dialog.id))throw Error('Unexpected review dialog');
 const id='#'+dialog.id,style=document.createElement('style');
 style.textContent=id+'::backdrop{background:transparent;backdrop-filter:none;-webkit-backdrop-filter:none}'+
 ['.ride-header','#navigation','#ridehud','#touch-zone','#hero-swimming','#reference-hud','#camera-capture','#ride-radio'].map(selector=>'body:has('+id+'[open]) > '+selector+'{visibility:hidden}').join('\n')+
 id+' details > summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}'+
 id+' details label{margin:4px 0;gap:8px;flex-wrap:wrap}'+
 id+' input[type=file]{max-width:100%;min-width:0}'+
 id+' button:focus-visible,'+id+' summary:focus-visible{outline:2px solid #b4ffee;outline-offset:2px}';
 document.head.append(style);
 return ()=>style.remove();
}
