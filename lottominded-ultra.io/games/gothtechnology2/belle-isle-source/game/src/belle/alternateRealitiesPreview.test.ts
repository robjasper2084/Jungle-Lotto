import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeAlternateStyle,alternateDisplayFilter,NOIR_FILTER_ID,NOIR_FILTER_MARKUP,ANIME_FILTER_ID,ANIME_FILTER_MARKUP} from './alternateRealitiesPreview.ts';

test('only the two implemented previews can opt in; all other values fail closed',()=>{
 for(const value of [undefined,null,'original','painting','synthwave','low-poly','cyberpunk',{},1]) {
  assert.equal(normalizeAlternateStyle(value),'original');
  assert.equal(alternateDisplayFilter(value,false),null);
 }
 assert.equal(normalizeAlternateStyle('noir'),'noir');
 assert.equal(alternateDisplayFilter('noir',false),`url("#${NOIR_FILTER_ID}")`);
 assert.equal(alternateDisplayFilter('noir',true),null);
 assert.equal(normalizeAlternateStyle('anime'),'anime');
 assert.equal(alternateDisplayFilter('anime',false),`url("#${ANIME_FILTER_ID}")`);
 assert.equal(alternateDisplayFilter('anime',true),null);
});

test('Noir keeps red dominance isolated from the original monochrome grade',()=>{
 assert.match(NOIR_FILTER_MARKUP,/type="saturate" values="0"/);
 assert.match(NOIR_FILTER_MARKUP,/4 -4 0 0 -.2/);
 assert.match(NOIR_FILTER_MARKUP,/4 0 -4 0 -.2/);
 assert.match(NOIR_FILTER_MARKUP,/in="redOverGreen" in2="redOverBlue" operator="in"/);
 assert.match(NOIR_FILTER_MARKUP,/in="redAccent" in2="graded" operator="over"/);
});

test('source integration remains opt-in and does not override quality or immersive rendering',()=>{
 const main=readFileSync(new URL('./main.ts',import.meta.url),'utf8');
 assert.match(main,/if\(import\.meta\.env\.VITE_BELLE_ALTERNATE_REALITIES_PREVIEW==='1'\)\{\s+try\{\s+const \{installAlternateRealitiesPreview\}=await import\('\.\/alternateRealitiesPreview\.ts'\)/);
 assert.match(main,/renderer\.xr\.addEventListener\('sessionstart',onEnter\)/);
 assert.match(main,/renderer\.xr\.removeEventListener\('sessionend',onExit\)/);
});

test('Anime color bands and luminance edge response are bounded',()=>{
 assert.match(ANIME_FILTER_MARKUP,/type="saturate" values="1.35"/);
 assert.equal((ANIME_FILTER_MARKUP.match(/type="discrete" tableValues="0 .17 .34 .56 .78 1"/g)||[]).length,3);
 assert.equal((ANIME_FILTER_MARKUP.match(/<feConvolveMatrix/g)||[]).length,1);
 assert.match(ANIME_FILTER_MARKUP,/order="3" kernelMatrix="0 -1 0 -1 4 -1 0 -1 0"/);
 assert.match(ANIME_FILTER_MARKUP,/in="ink" in2="bands" operator="over"/);
});
