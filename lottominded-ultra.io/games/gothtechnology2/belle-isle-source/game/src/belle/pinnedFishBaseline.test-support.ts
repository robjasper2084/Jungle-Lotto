import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';

// Byte-for-byte source from ca26f829f311adc5f39cd6024e7a35938ca627e9.
// Run the immutable reference on the same JS engine as the candidate: native
// libm implementations need not round transcendental operations identically.
// This keeps exact buffer/pose assertions without architecture-specific golden
// values, tolerances, Git-history access, or candidate-generated expectations.
const blobs={
 'nativeFish.ts':'9e0dcc348d0cdd00c0fea28d29c5c029a16f945e',
 'swimFish.ts':'6659dd8c79f2eab840c55ab9139017b5f84da84a',
 'fishingModels.ts':'ff06bde632c25575c4e3febb8626fb6f68a3164f',
 'fishingPlan.ts':'4719dfd2d88a01a17af3381e99088a35e9cbea96'
} as const;
type Name=keyof typeof blobs;
const urls=new Map<Name,Promise<string>>();

function fixtureURL(name:Name):Promise<string>{
 const cached=urls.get(name);if(cached)return cached;
 const pending=(async()=>{
  const bytes=readFileSync(new URL('./fixtures/fish-ca26f829/'+name+'.txt',import.meta.url));
  const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.equal(blob,blobs[name],name+' must remain the unmodified production reference');
  let code=stripTypeScriptTypes(bytes.toString('utf8'),{mode:'strip'});
  const imports=[...code.matchAll(/\bfrom\s+(['"])([^'"]+)\1/g)];
  for(const match of imports){
   const specifier=match[2],sibling=specifier.startsWith('./')?specifier.slice(2):'';
   const resolved=sibling in blobs?await fixtureURL(sibling as Name):
    specifier.startsWith('.')?new URL(specifier,import.meta.url).href:import.meta.resolve(specifier);
   code=code.replace(match[0],'from '+JSON.stringify(resolved));
  }
  return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
 })();
 urls.set(name,pending);return pending;
}

export async function pinnedFishBaseline(){
 const [native,swimming]=await Promise.all([
  import(await fixtureURL('nativeFish.ts')) as Promise<typeof import('./nativeFish.ts')>,
  import(await fixtureURL('swimFish.ts')) as Promise<typeof import('./swimFish.ts')>
 ]);
 return {addNativeFish:native.addNativeFish,swimFish:swimming.swimFish};
}
