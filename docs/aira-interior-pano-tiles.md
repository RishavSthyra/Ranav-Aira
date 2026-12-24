# AIRA interior panorama tiles

The 62 original 12K PNGs stay in `Interior Panos 12k`. The existing
`scripts/generate-panos.ts` recursively mirrors all four unit directories into
`public/Interior Panos 12k`, preserving spaces and original pano basenames.
Each image becomes a directory containing `meta.json`, `preview.jpg`, and
`tiles/tile_{col}_{row}.jpg`. No unit folders are flattened or renamed.

There are 15 images each for unit folders 1, 2, and 3, and 17 for folder 4.
All originals are 12,288 × 6,144. The grid is 16 × 8 (128 square 768 px tiles),
JPEG quality 95 with 4:4:4 chroma, with a 2,000 × 1,000 quality-90 JPEG preview.
This is the generator's existing format, without rescaling the full panorama.

Run from the repository root in PowerShell:

```powershell
$env:PANO_INPUT = (Resolve-Path -LiteralPath 'Interior Panos 12k').Path
$env:PANO_OUTPUT = Join-Path (Get-Location).Path 'public\Interior Panos 12k'
$env:PANO_FILE_CONCURRENCY = '1'
$env:PANO_TILE_CONCURRENCY = '8'
node --import tsx scripts/generate-panos.ts
node scripts/verify-aira-interior-panos.mjs
```

The bounded worker settings keep one full decoded PNG in memory. Completed pano
folders are skipped on rerun. Verification checks the preserved paths, every
metadata record, every expected tile, JPEG chroma, and fully decodes all output
images. Its summary is saved in `output/aira-interior-panos-verification.json`.

The raw folder and generated upload copies are Git-ignored, like the other pano
sets. Preparation itself does not upload or change camera mapping. The completed
8,060-file upload is now used by the AIRA interior viewer at
`https://cdn.sthyra.com/RANAV/AIRA/Panos/Interior%20Panos%2012k`, preserving the full
unit/pano/tile hierarchy. See `aira-interior-tours.md` for runtime checks.
