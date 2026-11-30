/** Return every original route-query field through one native JSON string.
 * The source-owned producer still runs once with the complete original input.
 * Its 20,000-point / 2,000-segment bounds remain authoritative. The codec keeps
 * exceptional scalars explicitly; shared/non-plain/colliding objects fall back
 * to the original Playwright value transport without repeating the producer.
 * This is an external proof-driver transport, not a terrain or collider cache. */
export function readEncodedStagedRoute({method,values}){
 const api=globalThis.__stagedLandmarkProof;
 if(method!=='routeGround'&&method!=='routeSweeps')throw Error('Unknown original route query');
 const raw=api[method](values),tag='__belleRouteScalar_v1__',fallback=Symbol('original value transport'),seen=new WeakSet();let scalars=0;
 try{
  const json=JSON.stringify(raw,function(key,value){
   // Source route receipts contain data fields. Preserve another object's
   // custom JSON representation through the original protocol, if encountered.
   const original=this[key];if(original!==value&&original!==null&&typeof original==='object')throw fallback;
   let code;
   if(value===undefined)code='undefined';
   else if(typeof value==='number'){
    if(Object.is(value,-0))code='-0';else if(Number.isNaN(value))code='NaN';else if(value===Infinity)code='+Infinity';else if(value===-Infinity)code='-Infinity';
   }
   if(code!==undefined){scalars++;return{[tag]:code};}
   if(value!==null&&typeof value==='object'){
    const prototype=Object.getPrototypeOf(value);
    if(!Array.isArray(value)&&prototype!==Object.prototype||Object.hasOwn(value,tag)||seen.has(value))throw fallback;
    seen.add(value);
   }else if(typeof value==='bigint'||typeof value==='function'||typeof value==='symbol')throw fallback;
   return value;
  });
  return 'BELLE_ROUTE_V1:'+scalars+':'+json;
 }catch(error){if(error===fallback)return raw;throw error;}
}

export function decodeStagedRoute(encoded){
 // Fallback values are already deserialized by the original protocol.
 if(typeof encoded!=='string')return encoded;
 const prefix='BELLE_ROUTE_V1:',tag='__belleRouteScalar_v1__';
 if(!encoded.startsWith(prefix))throw Error('Invalid original route transport');
 const end=encoded.indexOf(':',prefix.length),countText=encoded.slice(prefix.length,end);
 if(end<0||!/^(0|[1-9][0-9]*)$/.test(countText))throw Error('Invalid original route scalar count');
 const expected=Number(countText);if(!Number.isSafeInteger(expected))throw Error('Invalid original route scalar count');
 const json=encoded.slice(end+1);
 if(expected===0)return JSON.parse(json);
 let count=0,rootHolder;const undefinedFields=[];
 const value=JSON.parse(json,function(key,value){
  if(key==='')rootHolder=this;
  if(value!==null&&typeof value==='object'&&Object.hasOwn(value,tag)){
   if(Object.keys(value).length!==1)throw Error('Colliding original route scalar marker');
   count++;switch(value[tag]){
    case '-0':return -0;case 'NaN':return NaN;case '+Infinity':return Infinity;case '-Infinity':return -Infinity;
    case 'undefined':undefinedFields.push([this,key]);return null;
    default:throw Error('Invalid original route scalar marker');
   }
  }
  return value;
 });
 if(count!==expected)throw Error('Incomplete original route scalar transport');
 for(const [owner,key]of undefinedFields)owner[key]=undefined;
 return undefinedFields.some(([owner,key])=>owner===rootHolder&&key==='')?undefined:value;
}

export async function readStagedRoute(page,method,values){
 return decodeStagedRoute(await page.evaluate(readEncodedStagedRoute,{method,values}));
}
