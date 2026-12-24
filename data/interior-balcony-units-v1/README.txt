UNIT-SPECIFIC BALCONY PANORAMAS - WEBAPP AND SHOWROOM

Source: Y:\Rishav\Balcony_renders_Upscale
294 exact unit folders, 630 panoramas. Never substitute another unit by BHK.
Ground-floor G and floor 14 are retained exactly as supplied.

public/interior-balcony-units-v1/<unit>/<balcony name>/<original filename stem>/
  meta.json
  preview.jpg
  tiles/tile_<col>_<row>.jpg

Full source resolution: 8192 x 4096. Each panorama has 16 x 8 square
512px JPEG tiles at quality 95 / 4:4:4, plus a 2000px JPEG preview at quality 90.
Original PNGs remain untouched. The recursive generator preserves parent folders.

PowerShell regeneration (complete output folders are skipped):
$env:PANO_INPUT='Y:\Rishav\Balcony_renders_Upscale'
$env:PANO_OUTPUT='./public/interior-balcony-units-v1'
npm run generate:panos
node scripts/verify-unit-balconies.mjs

manifest.json records source paths; artwork-picks.json records reviewed balcony
centres and indoor doorway anchors on the 48 plan review sheets.
minimap-points.json contains fixed artwork-bound percentages. These are visual
navigation anchors, not surveyed camera coordinates.

Both modes load the selected unit's actual balcony media. Bare-shell uses the
matching unit plan. Furnished uses its existing representative BHK plan with
corresponding balcony positions, as approved by the user.
Each balcony has an explicit doorway return; original indoor neighbors stay fixed.

Checks:
node --import tsx --test lib/unit-balcony-panos.test.ts
node scripts/test-recursive-pano-generation.mjs
node scripts/test-unit-balconies-browser.mjs
node scripts/verify-unit-balconies.mjs
node scripts/verify-balcony-cloud-assets.mjs

Cloud verification defaults to localhost:3000 (override TEST_ORIGIN). It checks
all 630 remote metadata files plus preview/first-tile/last-tile availability and
CORS through the real signing API. The report is in
tmp/unit-balconies/cloud-verification.json. It does not upload or change R2.
For balcony-only browser smoke tests when separate indoor assets are absent,
set BALCONY_MEDIA_ONLY=1. Default browser tests also require indoor return navigation.

Generated media is excluded from Git like other large pano tile sets. The webapp
loads TULA/Panos/interior-balcony-units-v1/ through its signed Cloudflare asset
pipeline. Upload the nested output to that R2 prefix; the deployed webapp does not
need a local copy. manifest.publicBasePath remains the generation/offline path.
The separate showroom codebase retains local files for offline use.
No cloud upload or installer is performed by these scripts.

Local QA: the current signed-media worker rejects localhost:3002 with HTTP 403
for existing furnished media. PLAN_TEST_ASSET_ROOT can point the browser test
at the showroom offline-assets/r2 mirror for those existing assets only.
Balcony requests always use the real Cloudflare assets, not this mirror. This test option
does not change application routing or relax CDN access controls.
