import assert from 'node:assert/strict';

/** Visit the mapped footway through the staged Island Guide. */
export async function captureArmoryOverviewPose(page, expect) {
  if (!await page.locator('#ride-menu').isVisible()) await page.locator('#tools-toggle').click();
  await page.locator('#map-open').click();
  const title = page.getByRole('heading', {name:'Detroit Naval Armory footway overview QA', exact:true});
  const card = page.locator('#landmarks .landmark').filter({has:title});
  await expect(card).toBeVisible();
  await card.getByRole('button', {name:/Travel/}).click();
  await expect(page.locator('#guide')).not.toBeVisible();
  await page.bringToFront();
  await page.locator('#game').focus();
  await expect(page.locator('#ride-mode')).toHaveText('ON FOOT');
  await expect.poll(() => page.evaluate(() => {
    const pose = window.__gdsCamera();
    return Math.hypot(pose.position[0]-300.237, pose.position[2]+385.157);
  })).toBeLessThan(1.15);
  const camera = await page.evaluate(() => window.__gdsCamera());
  const [x,y,z] = camera.position;
  const toFacade = [347.56-x, 10.15-y, -199.39-z];
  const distance = Math.hypot(...toFacade);
  const alignment = camera.direction.reduce((sum, v, i) => sum + v*toFacade[i]/distance, 0);
  assert(camera.fovDegrees === 60 && alignment > Math.cos(Math.PI/180), 'Armory overview must face the facade');
  return {camera,footwayDistanceM:Math.hypot(x-300.237,z+385.157)};
}
