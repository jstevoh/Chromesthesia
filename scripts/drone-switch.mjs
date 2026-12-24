// Switches the drone on or off with a real tap or click, as a person does. On a wide screen that
// is the dot beside Drone in the top bar; a phone's tab has none, so there it is the Start or
// Stop button in the drone's menu, which this opens and closes again.
export async function switchDrone(pg, hasTouch) {
  // Two frames, however slow they come. A busy machine draws one every 250 ms and more, and a
  // menu read twice between two frames looks still while it slides: 1 tap in 18 went out early.
  const drawn = () => pg.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const hit = async (loc) => {
    // Once it stands still, on the screen: a menu waits beside the screen before it slides in.
    let r = null;
    for (let last = null, same = 0, i = 0; same < 2; i++) {
      if (i > 60) throw new Error('the drone switch never came to rest on the screen');
      r = await loc.boundingBox();
      const { width } = pg.viewportSize();
      same = r && last && r.x === last.x && r.y === last.y && r.x >= 0 && r.x + r.width <= width ? same + 1 : 0;
      last = r; await pg.waitForTimeout(100); await drawn();
    }
    const at = [r.x + r.width / 2, r.y + r.height / 2];
    await (hasTouch ? pg.touchscreen.tap(...at) : pg.mouse.click(...at));
  };
  const dot = pg.locator('button[title="Toggle Drone"]').first();
  if (await dot.isVisible()) return hit(dot);
  const tab = () => pg.evaluate(() => document.querySelector('button[title="Drone Settings"]').click());
  const start = pg.locator('[role=dialog][aria-label="Drone unit"] button').filter({ hasText: /^(Start|Stop)$/i }).first();
  await start.waitFor({ state: 'detached' }); // a menu just closed is still sliding away
  await tab(); await start.waitFor();
  const was = await start.textContent();
  await hit(start);
  for (let i = 0; await start.textContent() === was; i++) { // the tap has landed before the menu closes
    if (i > 40) throw new Error(`the drone's ${was} button did not answer`);
    await pg.waitForTimeout(50);
  }
  await tab(); await start.waitFor({ state: 'detached' });
}
