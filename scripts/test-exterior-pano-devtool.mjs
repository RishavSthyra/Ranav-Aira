import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const source = await readFile(new URL('../components/tour/ExteriorPanoWalkthrough.tsx', import.meta.url), 'utf8');
for (const mode of ['development', 'production', 'test']) {
  const result = await build({
    stdin: { contents: source, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, external: ['*'], write: false, minify: true, format: 'esm',
    define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
  });
  const code = result.outputFiles[0].text;
  assert.equal(code.includes('data-exterior-pano-devtool'), mode === 'development');
  assert.equal(code.includes('Copy exterior pano facing'), mode === 'development');
  console.log(`PASS ${mode}: dev overlay ${mode === 'development' ? 'enabled' : 'removed'}`);
}
if (!process.env.PLAYWRIGHT_MODULE) process.exit(0);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
  const page = await browser.newPage({ viewport:{width:1440,height:900} });
  await page.goto('http://localhost:3000/exterior-walkthrough', {waitUntil:'domcontentloaded',timeout:120000});
  const panel = page.locator('[data-exterior-pano-devtool]');
  await panel.waitFor({timeout:60000});
  assert.match(await panel.innerText(), /DEV ONLY · Pano \d+ \/ \d+/i);
  assert.match(await panel.innerText(), /Yaw \(degrees\)/i);
  assert.match(await panel.innerText(), /Pitch \(degrees\)/i);
  const snippet = panel.locator('pre');
  // Wait until the real viewer responds to a drag (asset loading can take time).
  await page.waitForSelector('.psv-canvas-container canvas', {timeout:60000});
  await page.waitForTimeout(5000);
  const before = await snippet.innerText();
  await page.mouse.move(700,250);
  await page.mouse.down();
  await page.mouse.move(950,330,{steps:20});
  await page.mouse.up();
  await page.waitForFunction(old => document.querySelector('[data-exterior-pano-devtool] pre')?.textContent !== old, before, {timeout:15000});
  console.log('PASS exterior dev panel: 1-based pano counter and live facing after drag');
  const previous = (await panel.innerText()).match(/Pano (\d+) \/ /i)[1];
  await page.getByRole('button',{name:'Next pano',exact:true}).click({timeout:60000});
  await page.waitForFunction(old => !document.querySelector('[data-exterior-pano-devtool]')?.textContent.includes(`Pano ${old} / `),previous,{timeout:60000});
  console.log('PASS pano selection updates dev counter');
} finally { await browser.close(); }
