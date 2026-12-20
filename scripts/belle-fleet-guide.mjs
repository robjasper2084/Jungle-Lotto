import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// Independent acceptance target shared by local builds and the public Pages game.
// Traffic publishes the entire seeded simulation at once. Wait for diagnostics,
// then report a wrong roster immediately instead of polling for an impossible count.
export async function waitForFleet(page){
 await page.waitForFunction(()=>Number.isInteger(window.carTrafficStatus?.()?.total),
  null,{timeout:180000});
}

export function assertIslandFleet(fleet){
 assert.equal(fleet?.total,4,'Expected four ambient road vehicles');
 assert.equal(fleet.cadillacs,1);
 assert.equal(fleet.chryslers,1);
 assert.equal(fleet.patrols,2);
 assert.equal(fleet.islandOnly,true,'All four road vehicles must stay on Belle Isle');
 assert.equal(fleet.cars.length,4);
 assert.equal(new Set(fleet.cars.map(c=>c.id)).size,4,'Traffic IDs must be distinct');
 assert.deepEqual(fleet.cars.map(c=>c.kind).sort(),
  ['cadillac','chrysler-black','dpd-mach-e','dpd-utility']);
 assert.deepEqual(fleet.cars.filter(c=>c.patrol).map(c=>c.kind).sort(),
  ['dpd-mach-e','dpd-utility']);
}

// The sole Chrysler changes roads as simulation time advances. Software and
// native renderers reach the Guide at quite different points along its path.
export function nearestPath(landmarks,available,target){
 assert.ok(Number.isFinite(target?.x)&&Number.isFinite(target?.z),'Missing live vehicle coordinates');
 const distance=p=>Math.hypot(p.x-target.x,p.z-target.z);
 const nearest=landmarks.filter(p=>available.has(p.name)&&Number.isFinite(distance(p)))
  .sort((a,b)=>distance(a)-distance(b))[0];
 assert.ok(nearest,'No mapped destinations offer Travel to path');
 return nearest.name;
}

export async function visitFleetLandmark(page,root,expect,vehicle,touch=false){
 const click=async locator=>{
  if(touch)await locator.scrollIntoViewIfNeeded({timeout:60000});
  await locator[touch?'tap':'click']({timeout:60000});
 };
 const menu=page.locator('#ride-menu');
 if(!await menu.evaluate(el=>el.open))await click(page.locator('#tools-toggle'));
 await expect(menu).toHaveAttribute('open','',{timeout:30000});
 await expect(page.locator('#map-open')).toBeVisible();
 await click(page.locator('#map-open'));
 await expect(page.locator('#guide')).toHaveAttribute('open','',{timeout:30000});
 const cards=page.locator('#landmarks .landmark').filter({has:page.getByRole('button',{name:'Travel to path',exact:true})});
 const available=new Set(await cards.locator('h3').allTextContents());
 // Retain the original coastline viewpoint for the Jetson evidence.
 let landmark='James Scott Memorial Fountain';
 if(vehicle==='chrysler'){
  const target=await page.evaluate(()=>window.carTrafficStatus?.()?.cars.find(c=>c.kind==='chrysler-black'));
  const map=JSON.parse(await readFile(resolve(root,'belle/map.json'),'utf8'));
  landmark=nearestPath(map.landmarks,available,target);
 }else assert.equal(vehicle,'jetson');
 const card=cards.filter({has:page.getByRole('heading',{name:landmark,exact:true})});
 await click(card.getByRole('button',{name:'Travel to path',exact:true}));
 await expect(page.locator('#guide')).not.toHaveAttribute('open','',{timeout:60000});
 // The Guide leaves the Ride menu open on some layouts. Resume the real loop.
 if(await menu.evaluate(el=>el.open))await click(menu.locator('[data-close="ride-menu"]'));
 await expect(menu).not.toHaveAttribute('open','',{timeout:30000});
 return landmark;
}
