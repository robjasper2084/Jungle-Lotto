// Walk from the Guide's entrance view to the public footway opposite the Armory.
const footway = {x: 300.237, z: -385.157};
const facade = {x: 347.56, y: 10.15, z: -199.39};
const camera = page => page.evaluate(() => window.__gdsCamera());
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

async function hold(page, keys, milliseconds) {
  try {
    for (const key of keys) await page.keyboard.down(key);
    await new Promise(resolve => setTimeout(resolve, milliseconds));
  } finally {
    for (const key of [...keys].reverse()) await page.keyboard.up(key);
  }
}

export async function walkToArmoryOverview(page) {
  await page.locator('#mount').click();
  await page.waitForFunction(() => document.querySelector('#ride-mode')?.textContent === 'ON FOOT');
  if (await page.locator('#view').getAttribute('aria-pressed') !== 'true') await page.locator('#view').click();
  await page.bringToFront();
  await page.locator('#game').focus();
  const deadline = Date.now() + 120000;
  let distance;
  do {
    const {position: [x,,z], direction: [dx,,dz]} = await camera(page);
    distance = Math.hypot(footway.x - x, footway.z - z);
    if (distance <= 1.15) break;
    const turn = wrap(Math.atan2(footway.x - x, footway.z - z) - Math.atan2(dx, dz));
    if (Math.abs(turn) > 0.12) {
      await hold(page, [turn > 0 ? 'a' : 'd'], Math.max(38, Math.min(700, Math.abs(turn) * 345)));
    } else {
      await hold(page, ['Shift','w'], Math.max(150, Math.min(4000, (distance - 0.85) / 5.4 * 1000)));
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  } while (Date.now() < deadline);
  if (distance > 1.15) throw Error('Armory footway was not reached. Distance in metres: ' + distance);

  const sensitivity = Number(await page.locator('#look-sensitivity').inputValue());
  const origin = await page.evaluate(() => {
    for (const y of [0.50,0.60,0.38,0.70]) for (const x of [0.53,0.70,0.35]) {
      const px = Math.round(innerWidth*x), py = Math.round(innerHeight*y);
      if (document.elementFromPoint(px, py)?.id === 'game') return [px,py];
    }
    return null;
  });
  if (!origin) throw Error('No clear canvas for the Armory camera');
  for (let i = 0; i < 40; i++) {
    const pose = await camera(page);
    const [x,y,z] = pose.position, [dx,dy,dz] = pose.direction;
    const yaw = wrap(Math.atan2(facade.x-x,facade.z-z) - Math.atan2(dx,dz));
    const pitch = Math.atan2(y-facade.y,Math.hypot(facade.x-x,facade.z-z)) - Math.atan2(-dy,Math.hypot(dx,dz));
    if (Math.abs(yaw) < 0.009 && Math.abs(pitch) < 0.01) return {camera:pose, footwayDistanceM:Math.hypot(x-footway.x,z-footway.z)};
    const moveX = Math.max(-120,Math.min(100,-yaw/(0.003*sensitivity)));
    const moveY = Math.max(-120,Math.min(120,pitch/(0.002*sensitivity)));
    await page.mouse.move(...origin);
    await page.mouse.down();
    try { await page.mouse.move(origin[0]+moveX,origin[1]+moveY,{steps:4}); }
    finally { await page.mouse.up(); }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw Error('Could not frame the Armory facade from the footway');
}
