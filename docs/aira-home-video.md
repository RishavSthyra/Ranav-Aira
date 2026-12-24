# AIRA home hero

The home page uses `public/aira-home/hero-hevc.mp4` and the mandatory first-frame
AVIF `public/aira-home/hero-preview.avif`. The large original
`public/Aira Home Page.mp4` is untouched and ignored by Git.

Run `node scripts/prepare-aira-home.mjs` to create missing outputs or pass
`--verify-only` to validate them. `data/aira-home-media.json` records sizes,
the source checksum and verified stream properties. Encoding matches the amenities:
Intel QSV HEVC, veryslow, ICQ 34, Main 10, hvc1 and fast-start MP4; preview is
SVT-AV1 preset 4, CRF 14, 10-bit AVIF. All 240 source frames remain 3840×2160,
60 fps and four seconds. The background output omits audio.

The preview is high-priority/eager and must finish decoding before the loader
can open, including return visits. A failed preview tries the existing AIRA
`hom1.avif`; failure of both offers Retry without revealing an empty hero.

Only one real video element downloads with `preload="auto"` during the logo
intro. The loader prefers a decoded two-second buffer but caps only this
optional wait at 3.15 seconds. It never waits for the entire film. Playback
starts after the intro; the still remains underneath until a presented video
frame triggers the crossfade. The browser may limit preloading on constrained
connections. No separate full-file fetch, Blob copy or duplicate warmup video
is used. Old TULA video/frame/GLB and brochure/amenity startup warmups are gone.

Hidden tabs pause playback. Reduced-motion users, HEVC-unsupported devices and
blocked autoplay keep the AVIF still. The source frame rate is unchanged, so
actual smoothness still depends on device decoding support.
