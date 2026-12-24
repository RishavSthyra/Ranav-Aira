import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
try {
  await page.goto('http://localhost:3001/exterior-walkthrough?role=display', { waitUntil: 'domcontentloaded', timeout: 120000 });
  console.log('Exterior page opened');
  await page.evaluate(() => {
    window.__exteriorStates = [];
    const capture = command => {
      if (command.type === 'exterior.state') {
        window.__exteriorState = command.payload;
        window.__exteriorStates.push(command.payload);
      }
      return true;
    };
    let api = { ...window.TrifectaPresenter, sendCommand: capture };
    Object.defineProperty(window, 'TrifectaPresenter', {
      configurable: true, get: () => api,
      set: value => { api = { ...value, sendCommand: capture }; },
    });
  });
  await page.waitForFunction(() => window.__exteriorState?.ready && !window.__exteriorState?.transitioning);
  console.log('Exterior viewer ready');
  for (const amenity of [null, 'pavilion', 'skating-ring']) {
    if (amenity) {
      const oldNode = await page.evaluate(() => window.__exteriorState.nodeId);
      await page.evaluate(amenityId => window.dispatchEvent(new CustomEvent('trifecta:control', {
        detail: { id: crypto.randomUUID(), type: 'exterior.amenity.select', payload: { amenityId } },
      })), amenity);
      await page.waitForFunction(old => window.__exteriorState?.nodeId !== old && !window.__exteriorState?.transitioning, oldNode);
    }
    await page.waitForTimeout(5500);
    const before = await page.evaluate(() => window.__exteriorState.yaw);
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => window.__exteriorState.yaw);
    const delta = Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before)));
    assert(delta > 0.015, `Auto-rotation must run after ${amenity || 'initial panorama'}: ${delta}`);
    console.log(`Auto-rotation after ${amenity || 'initial panorama'} passed (${delta.toFixed(3)} radians)`);
  }
  assert.equal(await page.getByText('YOU ARE HERE', {exact:true}).count(), 0);
  for (const [tower, flat, floor] of [['B','03','G'], ['B','05','1'], ['A','01','G']]) {
    await page.goto(`http://localhost:3001/walkthrough?tower=Tower+${tower}&flatNumber=${flat}&floorLabel=${floor}&mode=bare-shell`, {timeout:120000});
    await page.locator('[data-interior-ready="true"]').waitFor();
    assert.equal(await page.locator('[data-interior-mode]').getAttribute('data-interior-mode'), 'furnished');
    assert.equal(await page.getByRole('button', {name:/View Bare Shell/i}).count(), 0);
    console.log(`${tower}-${floor}${flat}: old bare-shell URL opens furnished, without toggle`);
  }
  console.log(JSON.stringify({errors}));
  assert.deepEqual(errors, []);
} catch (error) {
  console.log(await page.evaluate(() => ({url:location.href, state:window.__exteriorState, text:document.body.innerText.slice(-1800)})));
  throw error;
} finally { await browser.close(); }
