import assert from "node:assert/strict";
import test from "node:test";
import {
  EXTERIOR_INITIAL_PREVIEW_KEY,
  EXTERIOR_PANO_CDN_BASE_PATH,
  getExteriorPanoBasePath,
  getPublicExteriorAssetBase,
  resolveExteriorPanoAsset,
} from "./assets";

test("replacement exterior renders use uploaded v3 without an environment override", () => {
  assert.equal(getExteriorPanoBasePath(), "TULA/Panos/exterior-pano-v3");
  assert.equal(EXTERIOR_INITIAL_PREVIEW_KEY, "TULA/Panos/exterior-pano-v3/PANO.00000/preview.jpg");
});

test("initial and amenity previews follow the selected pano set, unrelated images do not", () => {
  assert.equal(resolveExteriorPanoAsset(EXTERIOR_INITIAL_PREVIEW_KEY, getExteriorPanoBasePath()),
    "TULA/Panos/exterior-pano-v3/PANO.00000/preview.jpg");
  assert.equal(resolveExteriorPanoAsset(`${EXTERIOR_PANO_CDN_BASE_PATH}/PANO.00238/preview.jpg`, getExteriorPanoBasePath()),
    "TULA/Panos/exterior-pano-v3/PANO.00238/preview.jpg");
  assert.equal(resolveExteriorPanoAsset(EXTERIOR_INITIAL_PREVIEW_KEY, EXTERIOR_PANO_CDN_BASE_PATH), EXTERIOR_INITIAL_PREVIEW_KEY);
  assert.equal(resolveExteriorPanoAsset("TULA/Images/logo.avif", getExteriorPanoBasePath()), "TULA/Images/logo.avif");
});

test("quick navigation preserves root-relative URLs instead of converting them to CDN URLs", () => {
  assert.equal(getPublicExteriorAssetBase("/exterior-pano-v3/"), "/exterior-pano-v3");
  assert.equal(getPublicExteriorAssetBase("https://example.com/panos/"), "https://example.com/panos");
  assert.equal(getPublicExteriorAssetBase(EXTERIOR_PANO_CDN_BASE_PATH), `https://cdn.sthyra.com/${EXTERIOR_PANO_CDN_BASE_PATH}`);
});
