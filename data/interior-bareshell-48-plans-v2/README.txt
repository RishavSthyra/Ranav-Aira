TULA bare-shell v2 — continuous window surrounds

960 source images at 8192 x 4096. Full-resolution 16 x 8 JPEG tile grids (512 x 512), quality 95, 4:4:4.
Small previews: 2000 x 1000 JPEG. No additional panorama downscaling or upscaling.
Webapp media is served through signed Cloudflare keys under TULA/Panos/interior-bareshell-48-plans-v2/.
The public folder is for local generation and the separate offline showroom; it is not needed in the deployed webapp.
Source manifests keep their local prefixes; buildUnitInteriorPanoData maps them to cloud keys at runtime.
Large generated media is excluded from Git; copying code alone does not deploy these assets.
Plan data and original per-plan JSON/CSV live here. PANO folder numbering comes from image filenames, never timeline frames.
See coordinate-comparison.json: 47 plans match v1; P07 uses the updated source positions and yaw.
All 294 apartments use their matching v2 bare-shell plan, including C-03/C-04 even floors (P33). Furnished sets are unchanged.
v1 data/media and the Y: source are retained, not overwritten or deleted.

Generate: set PANO_PACKAGE_VERSION=v2, PANO_INPUT_ROOT and PANO_COORDINATES_ROOT to the source folder,
then run node scripts/prepare-bareshell-plan-panos.mjs
Prepare app data: node scripts/organize-bareshell-v2-data.mjs

Verify deployed Cloudflare media with the webapp running on localhost:3000:
node scripts/verify-balcony-cloud-assets.mjs --bare-shell
This checks metadata, previews, first/last tile availability and CORS for all 960 panos.
Report: tmp/unit-balconies/bareshell-cloud-verification.json
Browser navigation check: node scripts/test-bareshell-v2-browser.mjs
