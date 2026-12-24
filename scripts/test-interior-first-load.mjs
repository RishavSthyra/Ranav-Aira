import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const page = await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(90000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const ready = id => page.locator(`[data-interior-ready="true"]${id ? `[data-interior-node="${id}"]` : ''}`).waitFor();
const snapshot = () => page.locator('.interior-direction-button').evaluateAll(buttons => buttons.map(button => ({label:button.ariaLabel,disabled:button.disabled,target:button.dataset.navigationTarget || null})));
async function rotate(degrees) {
  const yaw = degrees*Math.PI/180;
  await page.evaluate(yaw => Array.from(document.querySelectorAll('*')).find(el => el.photoSphereViewer).photoSphereViewer.rotate({yaw,pitch:0}), yaw);
  await page.waitForFunction(yaw => {
    const actual = Number(document.querySelector('[data-interior-yaw]')?.dataset.interiorYaw);
    return Math.abs(Math.atan2(Math.sin(actual-yaw),Math.cos(actual-yaw))) < .001;
  },yaw);
}
try {
  await page.goto(origin+'/walkthrough?tower=Tower+A&flatNumber=01&floorLabel=8&bhk=4',{waitUntil:'domcontentloaded'});
  await ready();
  const entry = await page.locator('[data-interior-node]').getAttribute('data-interior-node');
  await rotate(60);
  const first = await snapshot();
  console.log('FRESH ENTRY AT 60 DEGREES',JSON.stringify(first));
  const enabled = page.locator('.interior-direction-button:enabled').first();
  const target = await enabled.getAttribute('data-navigation-target');
  await enabled.click();
  await ready(target);
  await page.locator(`button[data-pano-node="${entry}"]:visible`).click();
  await ready(entry);
  await rotate(60);
  const revisited = await snapshot();
  assert.deepEqual(revisited,first,'Identical position and view must not depend on a minimap visit');
  console.log('PASS first-load and revisit have identical navigation');
  if (!process.argv.includes('--inspect-only')) {
    assert(first.find(button => button.label==='Move forward').target,'Connected diagonal route must work before any minimap visit');
    const kitchenEntry = 'Pano_Spline_03_F0010';
    await page.locator(`button[data-pano-node="${kitchenEntry}"]:visible`).click();
    await ready(kitchenEntry);
    await rotate(-60);
    const forward = page.getByRole('button',{name:'Move forward',exact:true});
    assert(await forward.isEnabled(),'Diagonal dining route must not be locked');
    const next = await forward.getAttribute('data-navigation-target');
    await forward.click();
    await ready(next);
    console.log('PASS diagonal movement responds on first click');

    // User screenshot: at the front corridor, puja door on the left and
    // dining straight ahead. The old graph required a sideways foyer detour.
    await page.locator('button[data-pano-node="Pano_Spline_05_F0016"]:visible').click();
    await ready('Pano_Spline_05_F0016');
    await rotate(180);
    for (const [label, destinations] of [
      ['Move forward', ['Pano_Spline_01_F0001', 'Pano_Spline_01_F0002', 'Pano_Spline_03_F0010']],
      ['Move back', ['Pano_Spline_01_F0002', 'Pano_Spline_01_F0001', 'Pano_Spline_05_F0016']],
    ]) {
      for (const destination of destinations) {
        const arrow = page.getByRole('button', {name:label, exact:true});
        await page.waitForFunction(({label, destination}) =>
          Array.from(document.querySelectorAll('.interior-direction-button')).some(button =>
            button.ariaLabel === label && button.dataset.navigationTarget === destination && !button.disabled),
          {label, destination});
        await arrow.click();
        await ready(destination);
      }
    }
    console.log('PASS screenshot route: Forward through living/dining, Back to corridor, no minimap detour');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
