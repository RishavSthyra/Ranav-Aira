import assert from 'node:assert/strict';

const routes = ['/', '/about', '/amenities', '/area-map', '/project-overview',
  '/master-plan', '/exterior-walkthrough', '/clubhouse-walkthrough',
  '/tower-select', '/project-layout', '/walkthrough', '/interior-kitchen-foyer'];
const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:3000';
const decode = value => value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#x27;', "'");
const pending = [...routes];
await Promise.all(Array.from({ length: 2 }, async () => {
  while (pending.length) {
    const route = pending.shift();
    const response = await fetch(new URL(route, baseUrl), {
      headers: { 'User-Agent': 'Twitterbot/1.0' },
      signal: AbortSignal.timeout(60000),
    });
    assert.equal(response.status, 200, route);
    const html = await response.text();
    const title = decode(html.match(/<title>(.*?)<\/title>/s)?.[1] || '');
    const meta = {};
    for (const tag of html.matchAll(/<meta\s[^>]*>/g)) {
      const attrs = Object.fromEntries([...tag[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, decode(value)]));
      meta[attrs.name || attrs.property] = attrs.content;
    }
    assert(title.includes('AIRA by Ranav'), `${route}: branded browser title`);
    assert.equal(title.match(/AIRA by Ranav/g)?.length, 1, `${route}: no duplicated title suffix`);
    assert(meta.description?.includes('AIRA'), `${route}: AIRA description`);
    assert.equal(meta['og:title'], title, `${route}: matching share title`);
    assert.equal(meta['twitter:title'], title, `${route}: matching Twitter title`);
    assert.equal(meta['og:site_name'], 'AIRA by Ranav', route);
    assert.equal(meta['og:description'], meta.description, route);
    assert.equal(meta['twitter:description'], meta.description, route);
    assert.doesNotMatch(JSON.stringify({ title, meta }), /tula|whispers of trees/i, route);
    assert.match(html, /<link[^>]+rel="icon"[^>]+href="\/Ranav%20Group%20Logo%20Fev%20Icon.png"/, `${route}: Ranav Group icon`);
    console.log(`PASS ${route}: ${title}`);
  }
}));

const removed3DPage = await fetch(new URL('/master-plan-3d', baseUrl), {
  signal: AbortSignal.timeout(60000),
});
assert.equal(removed3DPage.status, 404, 'Removed standalone 3D masterplan stays unavailable');
await removed3DPage.body?.cancel();
console.log('PASS /master-plan-3d: removed (404)');
