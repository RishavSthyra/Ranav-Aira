# Cloudflare exterior replacement renders

Source: `Exterior_pano_12k_v3/` (251 PNGs, frames 00000–00250).
Output: `public/exterior-pano-v3/PANO.XXXXX/`.

Each replacement preserves the supplied 12288 × 6144 resolution, split into
128 JPEG tiles (16 columns × 8 rows, 768 × 768 pixels), quality 95, 4:4:4 chroma.
Each pano also has a 2000-pixel preview and `meta.json`.

The canonical navigation file remains unchanged:
`data/TULA Landscape 2026-10-15_pano_walkthrough_data.json` (251 nodes).
The repaired frame 00244 and added frames 00245–00250 were supplied on
2026-12-14. All seven passed full-resolution PNG decoding before tiling.
All 251 output folders now use the new renders; no old-image fallbacks remain.
The seven temporary old-image folders were preserved outside the served output
at `tmp/exterior-v3-old-tail-backup/`.

Development and production use the Cloudflare R2 prefix
`TULA/Panos/exterior-pano-v3` for tiles, metadata, initial preload, and exterior
menu previews, through the existing signed Cloudflare asset delivery.
No showroom assets or code are changed by this webapp replacement.

Both source and generated folders are gitignored and are not needed at runtime.
R2 inventory verification on 2026-12-14 matched all 32,630 generated files and
251 source PNGs by path and size. Sources are backed up separately under
`TULA/Panos/Exterior_pano_12k_v3/`; the viewer uses the tiled set, not raw PNGs.
The production website needs a deployment of this code to use v3.
Signed Cloudflare delivery was also checked for all 251 metadata files,
previews, and first/last tiles, including CORS headers. The browser navigation
test passed with local panorama requests blocked (81 cloud asset requests,
no failed asset responses).

## Generate or resume locally (PowerShell)

```powershell
$env:PANO_INPUT = (Resolve-Path 'Exterior_pano_12k_v3').Path
$env:PANO_OUTPUT = Join-Path (Get-Location).Path 'public/exterior-pano-v3'
$env:PANO_FILE_CONCURRENCY = '2'
$env:PANO_TILE_CONCURRENCY = '4'
npm run generate:panos
```

The generator maps `Exterior Pano.00000.png` to `PANO.00000` and preserves
the existing frame IDs. Finished panoramas are skipped on resume. If replacing
an already generated frame, first move that frame's output folder to a backup
outside the output root: otherwise the generator will skip it.

## Verify

Cloud runtime (local generated assets are blocked by this browser test):

```powershell
node scripts/test-exterior-cloud-panos.mjs
```

Optional local generation verification (requires retaining both local folders):

```powershell
node scripts/verify-exterior-panos-v3.mjs
node node_modules/tsx/dist/cli.mjs --test lib/exterior-tour/assets.test.ts lib/exterior-tour/pano.test.ts
```

The asset verification checks every navigation node, tile filename and file
size; confirms source resolution; and decodes each preview plus five tiles
per panorama. Every navigation frame must have a corresponding replacement
source; there are no retained-frame exceptions.
