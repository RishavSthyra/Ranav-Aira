TULA bare-shell plan data - LOCAL DATA / R2 TILED MEDIA

manifest.json indexes all 48 plan types. Each original type/unit/floor folder contains:
  plan.json - app-ready coordinates, explicit PANO mapping, tile layout and media base URLs.
  <unit>_panoramas.json - byte-for-byte original coordinate export.
  <unit>_panoramas_frame_manifest.csv - byte-for-byte original timeline export.

Use each plan's assetBaseUrl + pano.meta / pano.preview / pano.tileUrl for CDN media.
Folder components are URL-encoded in assetBaseUrl; R2 keys retain the original folder names.
Replace {col}/{row} in tileUrl with the tile coordinates. Tile layout is also embedded locally.
Coordinates/angles are unchanged. No room names, apartment memberships or floor assignments were inferred.
The export's frame is a TIMELINE FRAME, not its PANO folder number; use panoFolder.

R2 destination: s3://sthyra-assets/TULA/Panos/interior-bareshell-48-plans-v1/
Upload selection: 122880 JPEG tiles, 960 small previews, 960 tile-layout JSON files.
No full panoramas, coordinate exports, plan indices, CSVs or generation logs are uploaded.
meta.json is only the tiny tile layout, not the original coordinate export.
The old metadata copies inside public are preserved for generation verification and excluded from upload.
Nothing is deleted locally, on the NAS or remotely. This preparation script does not access the NAS/network.
Application routing: lib/unit-interior-tours.ts uses the canonical tower/flat/floor schedule.
Only C-03/C-04 on G, 2, 4, 6, 8, 10 and 12 keep the existing furnished + bare-shell tours (14 units).
The other 280 units use their exact new bare-shell variant (47 packages; P33 remains preserved).
Public floor 14 uses the upper odd-floor variant. A matching type name alone never selects a tour.
Minimaps use the same corrected unit-plan images as flat details, with 20 clickable panorama POIs.
Image alignment: data/unit-interior-minimaps.json (approximate foyer/entrance registration; Tower D rotated -13 degrees).
Point labels are numbered; no room names were inferred. Navigation uses spatial neighbors, not export-list order.
Read-only cloud/media check: node scripts/verify-unit-interior-panos.mjs http://localhost:3000
Routing/data tests: npx tsx --test lib/unit-interior-tours.test.ts

Preview the upload without changing R2:
aws s3 sync "C:\Users\HP\Downloads\TULA\public\interior-bareshell-48-plans-v1" "s3://sthyra-assets/TULA/Panos/interior-bareshell-48-plans-v1/" --endpoint-url "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com" --profile r2 --region auto --exclude "*" --include "*/PANO.*/tiles/tile_*.jpg" --include "*/PANO.*/preview.jpg" --include "*/PANO.*/meta.json" --no-progress --dryrun

Upload (does not delete objects; can update matching destination keys):
aws s3 sync "C:\Users\HP\Downloads\TULA\public\interior-bareshell-48-plans-v1" "s3://sthyra-assets/TULA/Panos/interior-bareshell-48-plans-v1/" --endpoint-url "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com" --profile r2 --region auto --exclude "*" --include "*/PANO.*/tiles/tile_*.jpg" --include "*/PANO.*/preview.jpg" --include "*/PANO.*/meta.json" --no-progress

Recreate/verify local data:
node scripts/organize-bareshell-pano-data.mjs
node scripts/organize-bareshell-pano-data.mjs --verify

References: https://developers.cloudflare.com/r2/examples/aws/aws-cli/
https://docs.aws.amazon.com/cli/latest/reference/s3/sync.html
