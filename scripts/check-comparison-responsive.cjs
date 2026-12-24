const { chromium } = require('C:/Users/HP/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = process.env.PLAN_TEST_URL || 'http://localhost:3000';
    if (process.env.PLAN_TEST_ASSET_ROOT) {
      await page.route('**/api/sign-asset?*', async route => {
        const key = new URL(route.request().url()).searchParams.get('key');
        if (!key?.startsWith('TULA/Images/unit-plans/')) return route.continue();
        await route.fulfill({ json: { url: `/__plan_fixture?key=${encodeURIComponent(key)}` } });
      });
      await page.route('**/__plan_fixture?*', async route => {
        const key = new URL(route.request().url()).searchParams.get('key');
        await route.fulfill({ path: path.join(process.env.PLAN_TEST_ASSET_ROOT, key), contentType: 'image/avif' });
      });
    }
    const { apartments } = await (await page.request.get(`${base}/api/inventory`, { timeout: 120000 })).json();
    const units = ['B-1002', 'A-101'].map(title => apartments.find(unit => unit.title === title));
    assert(units.every(Boolean));
    await page.goto(`${base}/master-plan/compare?${units.map(unit => `units=${unit.id}`).join('&')}`, { timeout: 120000 });
    await page.waitForFunction(() => document.querySelectorAll('article img').length === 2 && [...document.querySelectorAll('article img')].every(img => img.complete && img.naturalWidth > 10), null, { timeout: 120000 });
    fs.mkdirSync('tmp/comparison-responsive', { recursive: true });
    for (const [width, height] of [[390,844], [768,1024], [1024,768], [1280,720], [1440,900], [1920,1080], [2560,1440], [3840,2160], [3440,1440]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(700);
      const result = await page.evaluate(() => {
        const main = document.querySelector('main.custom-scrollbar');
        const rect = el => el.getBoundingClientRect().toJSON();
        const cards = [...main.querySelectorAll('article')];
        const facts = [...main.querySelectorAll('dl')];
        const content = cards[0].parentElement.parentElement;
        const overflows = [...main.querySelectorAll('article, dl, dt, dd, aside, footer')].filter(el => el.scrollWidth > el.clientWidth + 2).map(el => ({ tag: el.tagName, text: el.textContent.slice(0, 60), width: el.clientWidth, scroll: el.scrollWidth }));
        return {
          horizontalOverflow: main.scrollWidth > main.clientWidth + 2,
          cards: cards.map(rect),
          facts: facts.map(rect),
          content: rect(content),
          layout: rect(main.firstElementChild),
          available: main.clientWidth,
          overflows,
          framesFit: [...main.querySelectorAll('article [data-unit-plan-rotation]')].every(el => {
            const a = el.getBoundingClientRect(), b = el.firstElementChild.getBoundingClientRect();
            return a.width > 0 && a.height > 0 && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2;
          }),
        };
      });
      assert(!result.horizontalOverflow, `${width}: main horizontal overflow`);
      assert.deepEqual(result.overflows, [], `${width}: content overflow`);
      assert(result.framesFit, `${width}: plan frame fit`);
      assert(result.facts.every(fact => fact.top >= Math.max(...result.cards.map(card => card.bottom))), `${width}: facts overlap plans`);
      if (width >= 768) assert(result.cards[0].right <= result.cards[1].left, `${width}: cards overlap`);
      else assert(result.cards[0].bottom <= result.cards[1].top, `${width}: stacked cards overlap`);
      if (width >= 1920) {
        assert(result.layout.width >= result.available - 2, `${width}: layout must use full width`);
        assert(result.cards[1].right > width * 0.95, `${width}: excessive right margin`);
      }
      await page.screenshot({ path: `tmp/comparison-responsive/${width}x${height}.png` });
      console.log(`PASS ${width}x${height}: full-width layout, no overflow/overlap, plans fit`);
      const expand = page.getByRole('button', { name: 'Enlarge both floor plans', exact: true });
      if (width >= 768) {
        const swapBox = await page.getByRole('button', { name: 'Swap compared residences', exact: true }).boundingBox();
        const expandBox = await expand.boundingBox();
        assert(expandBox.y >= swapBox.y + swapBox.height, 'Expand button below swap, without overlap');
      }
      await expand.click();
      const dialog = page.getByRole('dialog', { name: 'Compare floor plans', exact: true });
      await dialog.waitFor();
      await page.waitForTimeout(200);
      const enlarged = await dialog.evaluate(el => {
        const figures = [...el.querySelectorAll('figure')].map(fig => fig.getBoundingClientRect().toJSON());
        return {
          figures,
          fits: [...el.querySelectorAll('[data-unit-plan-rotation]')].every(frame => {
            const a = frame.getBoundingClientRect(), b = frame.firstElementChild.getBoundingClientRect();
            return a.width > 0 && a.height > 0 && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2;
          }),
          overflow: el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2,
        };
      });
      assert.equal(enlarged.figures.length, 2);
      assert(enlarged.figures[0].right <= enlarged.figures[1].left);
      assert(enlarged.figures.every(fig => fig.bottom <= height && fig.left >= 0 && fig.right <= width));
      assert(enlarged.fits && !enlarged.overflow);
      await page.screenshot({ path: `tmp/comparison-responsive/both-${width}x${height}.png` });
      await page.keyboard.press('Tab');
      assert(await dialog.evaluate(el => el.contains(document.activeElement)), 'Focus stays within modal');
      if (width === 1920) await page.getByRole('button', { name: 'Close enlarged comparison', exact: true }).click();
      else await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert(await expand.evaluate(el => el === document.activeElement), 'Focus returns to expand button');
      console.log(`PASS ${width}x${height}: both plans side by side, modal fitting, close and keyboard focus`);
    }
    await page.getByRole('button', { name: 'Swap compared residences', exact: true }).click();
    await page.waitForTimeout(700);
    assert((await page.locator('article').first().innerText()).includes('A-101'));
    await page.getByRole('button', { name: 'Enlarge A-101 floor plan', exact: true }).click();
    await page.getByAltText('A-101 enlarged floor plan').waitFor();
    await page.keyboard.press('Escape');
    await page.getByAltText('A-101 enlarged floor plan').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Clear all', exact: true }).click();
    await page.getByRole('button', { name: 'Select residence 1', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Select residence 2', exact: true }).waitFor();
    assert(await page.getByRole('button', { name: 'Enlarge both floor plans', exact: true }).isDisabled());
    await page.getByRole('button', { name: 'Select residence 1', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, [], 'No runtime errors');
    console.log('PASS: swap, enlarge, Escape, clear, empty slots and residence picker');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
