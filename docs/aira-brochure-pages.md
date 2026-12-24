# AIRA Midnight V1 Lounge page previews

The supplied `AIRA-Midnight-V1-Lounge-Individual-Pages.pdf` is rendered as 40
complete, ordered AVIF page images in:

`public/brochures/aira-midnight-v1-lounge/page-001.avif` through `page-040.avif`.

- 2,122 x 3,000 pixels per portrait page; the original PDF CropBox is preserved.
- AVIF quality 80, effort 4, full 4:4:4 chroma, 8-bit sRGB.
- Text, embedded images, masks, backgrounds and page numbering are rendered
  together. No page or repeated artwork is skipped, cropped or redesigned.
- `manifest.json` lists all 40 URLs, dimensions, byte sizes, hashes and measured
  PSNR against the lossless page render. Every AVIF is fully decoded to verify
  that it is readable and has the correct dimensions.
- These are web previews, not lossless print masters. The original PDF is not
  modified or copied into `public`.
- The website reader now uses these AIRA images, and the site's Brochure links
  open `/project-overview` rather than the legacy TULA PDF.

Verified export: 40 AVIFs, 52,644,909 bytes total (50.21 MiB), 88.87% smaller
than the supplied PDF. The largest page is 1,887,918 bytes. Minimum measured
PSNR is 40.12 dB. All 40 files were fully decoded, hash-checked, and reviewed
on contact sheets; small plan labels were also inspected at native resolution.

Regenerate with installed Poppler (`pdfinfo`, `pdftoppm`) and project Sharp:

```powershell
node scripts/prepare-aira-brochure-pages.mjs "C:\Users\HP\Downloads\AIRA-Midnight-V1-Lounge-Individual-Pages.pdf"
```

Temporary lossless renders use `tmp/pdfs/aira-midnight-v1-lounge`. The cleanup
command was blocked by the execution policy, so this Git-ignored cache remains
on disk; it is not part of the public export or Git upload.
Review PNG contact sheets live under `output/pdf/aira-midnight-v1-lounge-review`.
Both trees are Git-ignored. Cached renders and exported AVIFs are verified
before being reused; the original PDF's SHA-256 is the cache registration.

## Website reader

The original portrait ratio is retained with uncropped `object-contain` images.
Desktop reading uses 21 views: front cover alone, pages 2-3 through 38-39 in
two-page spreads, then back cover alone. Narrow phones show a readable single
page. A measured viewport fits the book without the former bottom pager space.
Plain side chevrons retain 48 x 56 px targets (42 x 52 px on phones), without
visible pills, borders or containers. Page clicks and swipes turn the book;
keyboard Left/Right and Home/End are also supported. Nearby pages are decoded
in bounded batches, while the rest can warm the HTTP cache without decoding
all 40 pages into memory.

The supplied `public/Edit _input_ _input is a measured picture of a real place_ s (1).avif`
fills the entire screen behind the book with centered `object-fit: cover`.
It scales only as much as needed to avoid empty bands, with no extra zoom
transform. Its static import produces a fingerprinted,
immutable Next asset. The root layout preloads that same URL at low priority
on every route, starting before the user navigates to the reader. Normal
browser cache eviction/network limitations still apply; it does not block the
home preloader or claim guaranteed offline storage. A separate dark translucent
glass layer with 6.4 px blur (4 px on phones) sits above the background and below
the sharp book. The glass has no white wash; plain warm-light chevrons retain
contrast against the darker backdrop.
