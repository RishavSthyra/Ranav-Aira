import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SignedImage from "../components/common/SignedImage";
import { resolveLatestUnitPlan } from "../../lib/unit-plan-assets";
import { getCachedSignedAssetUrl, getSignedAssetUrl, getSignedAssetUrls } from "./signed-assets";
import { AIRA_INTERIOR_PANO_BASE_PATH } from "../../lib/aira-interior-assets";

test("the flat-plan image renders a local AVIF immediately rather than a loading placeholder", () => {
  const src = "/unit-plans/v2/block-a/flat-01/ground-even.avif";
  const html = renderToStaticMarkup(createElement(SignedImage, { src, alt: "A-G01 plan", width: 493, height: 1066 }));
  assert(html.includes(`src="${src}"`));
  assert(!html.includes("data:image/gif"));
});

test("local unit plans resolve immediately and mixed batches only sign remote keys", async (context) => {
  const local = "/unit-plans/v2/block-a/flat-01/ground-even.avif";
  const remote = "TULA/Images/unit-plan-test.avif";
  let requestCount = 0;
  context.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    requestCount++;
    assert.deepEqual(JSON.parse(String(init.body)), { keys: [remote] });
    return new Response(JSON.stringify({ urls: { [remote]: "https://assets.sthyra.com/signed-test" } }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  assert.equal(getCachedSignedAssetUrl(local), local);
  assert.equal(await getSignedAssetUrl(local), local);
  assert.deepEqual(await getSignedAssetUrls([local]), { [local]: local });
  assert.equal(requestCount, 0);
  assert.deepEqual(await getSignedAssetUrls([local, remote]), { [local]: local, [remote]: "https://assets.sthyra.com/signed-test" });
  assert.equal(requestCount, 1);
});

test("uploaded unit plans use the signed Cloudflare URL without a local image fallback", async (context) => {
  const plan = resolveLatestUnitPlan("B", "05", "First+Odd");
  assert(plan);
  const filename = "Tower B - Flat 05 - 3.5BHK 3T Type 1 - First + Odd Floors - North.avif";
  assert.equal(plan.r2Key, `TULA/Images/unit-plans/v3-corrected/${filename}`);
  assert.equal(plan.image, `https://cdn.sthyra.com/TULA/Images/unit-plans/v3-corrected/${encodeURIComponent(filename)}`);
  const signed = `https://assets.sthyra.com/TULA/Images/unit-plans/v3-corrected/${encodeURIComponent(filename)}?sig=test`;
  let requests = 0;
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    requests++;
    const request = new URL(String(input), "http://localhost:3000");
    assert.equal(request.pathname, "/api/sign-asset");
    assert.equal(request.searchParams.get("key"), plan.r2Key);
    return new Response(JSON.stringify({ url: signed }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  assert.equal(await getSignedAssetUrl(plan.image), signed);
  assert.equal(await getSignedAssetUrl(plan.r2Key), signed);
  assert.equal(requests, 1);
  const html = renderToStaticMarkup(createElement(SignedImage, { src: plan.image, alt: "B-105 plan", width: 1109, height: 633 }));
  assert(html.includes(`src="${signed}"`));
  assert(!html.includes('src="/unit-plans/'));
  assert(!html.includes("data:image/gif"));
});

test("public AIRA interior availability/previews bypass signing while unrelated private keys still sign", async (context) => {
  const base = `${AIRA_INTERIOR_PANO_BASE_PATH}/Ranav%20Aira%20unit%201%20%20Panos/render.00000`;
  const publicAssets = ["meta.json", "preview.jpg", "tiles/tile_15_7.jpg"].map(file => `${base}/${file}`);
  const privateKey = "TULA/Images/interior-cloud-regression-private.avif";
  const signed = "https://assets.sthyra.com/private-regression?sig=test";
  let requests = 0;
  context.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    requests++;
    assert.deepEqual(JSON.parse(String(init.body)), { keys: [privateKey] });
    return Response.json({ urls: { [privateKey]: signed } });
  });
  for (const url of publicAssets) {
    assert.equal(getCachedSignedAssetUrl(url), url);
    assert.equal(await getSignedAssetUrl(url), url);
  }
  assert.deepEqual(await getSignedAssetUrls(publicAssets), Object.fromEntries(publicAssets.map(url => [url, url])));
  assert.equal(requests, 0);
  const mixed = await getSignedAssetUrls([...publicAssets, privateKey]);
  assert.equal(mixed[privateKey], signed);
  assert(publicAssets.every(url => mixed[url] === url));
  assert.equal(requests, 1);
  assert.equal(getCachedSignedAssetUrl(`${AIRA_INTERIOR_PANO_BASE_PATH}-other/meta.json`), null,
    "A similar-looking prefix must not bypass signing");
});
