import assert from "node:assert/strict";
import fs from "node:fs/promises";

// HTTP/SSR integration checks, not a substitute for browser/WebGL interaction QA.
const manifest = JSON.parse(await fs.readFile("data/aira-balcony-panos.json", "utf8"));
const origin = process.env.AIRA_TEST_ORIGIN ?? "http://localhost:3000";
const units = [...new Set(manifest.panoramas.map(pano => pano.unit))];
const routes = [
  ...units.map(unit => ({ unit })),
  ...manifest.panoramas.map(pano => ({ unit: pano.unit, pano })),
];
let done = 0;
for (let start = 0; start < routes.length; start += 4) {
  await Promise.all(routes.slice(start, start + 4).map(async ({ unit, pano }) => {
    const params = new URLSearchParams({ project: "aira", unit });
    if (pano) params.set("balcony", pano.camera);
    const response = await fetch(`${origin}/walkthrough?${params}`, { signal: AbortSignal.timeout(120_000) });
    const html = await response.text();
    assert.equal(response.status, 200, `${params}: HTTP ${response.status}`);
    assert(html.includes(`data-aira-interior-unit="${unit}"`), `${params}: wrong/missing residence`);
    assert(!html.includes('id="__next_error__"'), `${params}: error boundary`);
    const serialized = html.replaceAll('\\"', '"');
    assert(serialized.includes('"balconyPanoBasePath":"https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1"'),
      `${params}: balcony config is not CDN-only`);
    assert(!serialized.includes('"balconyPanoBasePath":"/aira-balcony-panos-v1"'), `${params}: local balcony config leaked`);
    if (pano) {
      assert(html.includes(pano.panoId), `${params}: selected panorama missing`);
      assert(html.includes(`unit_balcony_aira_${unit}_cam${pano.camera}`), `${params}: selected node missing`);
      assert(html.includes(`https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1/${pano.panoId}/preview.jpg`),
        `${params}: CDN preview preload missing`);
    }
    done++;
  }));
  if (done % 20 === 0 || done === routes.length) console.log(`Verified ${done}/${routes.length} routes`);
}
for (const query of ["unit=401&balcony=013", "unit=405&balcony=016", "unit=1301", "unit=0101"]) {
  const response = await fetch(`${origin}/walkthrough?project=aira&${query}`, { signal: AbortSignal.timeout(120_000) });
  const html = await response.text();
  // Next can stream notFound after a 200 header; its noindex/error boundary must be present.
  assert(response.status === 404 || /NEXT_HTTP_ERROR_FALLBACK;404|name="robots" content="noindex"/.test(html),
    `${query}: invalid camera/unit was not rejected`);
}
console.log(JSON.stringify({ unitRoutes: units.length, balconyDeepLinks: manifest.panoramas.length, rejectedInvalidRoutes: 4 }));
