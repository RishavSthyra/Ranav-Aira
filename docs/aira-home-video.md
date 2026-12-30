# AIRA home hero

The home page uses `public/aira-home/day-night-cycle-hevc-v1.mp4` and the mandatory
first-frame AVIF `public/aira-home/day-night-cycle-preview-v1.avif`. It plays the
cloud timelapse, then night-to-day, then repeats indefinitely. The sources
`C:/Users/HP/Downloads/Ranav - Cloud Timelapse 4K.mp4` and
`C:/Users/HP/Downloads/Ranav - Night to Day Transition.mp4` remain untouched
outside the repository. New asset filenames avoid stale browser caches.

Both joins are encoded as 300 ms crossfades, including the night-to-day return
to the first clip. This is one 18.4-second 4096×2304/30 fps MP4, not a browser
source swap or multiple playing video elements. The cycle starts 300 ms into
the first source; its first 300 ms play during the final dissolve, ending on
the frame immediately before the start. The wrap therefore never replays a
head segment or inserts a black frame. The AVIF is this exact playback start.
Camera framing, object-cover placement and playback speed are unchanged.

The two separately compressed clips are retained as
`public/aira-home/cloud-timelapse-hevc.mp4` and
`public/aira-home/night-to-day-hevc.mp4`. Runtime requests only the combined
cycle and its preview; it does not download those extra standalone copies.
`data/aira-home-loop.json` records both sources, encoding, timing and checksums.
Run `node scripts/prepare-aira-home-loop.mjs` (optional `--first=...`,
`--second=...`, `--verify-only`) to reproduce or validate the sequence.

Run `node scripts/prepare-aira-home.mjs` to create missing outputs or pass
`--verify-only` to validate them. On another machine, supply
`--input="C:/path/to/Ranav - Cloud Timelapse 4K.mp4"`. `data/aira-home-media.json` records sizes,
the source checksum and verified stream properties. Encoding matches the amenities:
Intel QSV HEVC, veryslow, ICQ 34, Main 10, hvc1 and fast-start MP4; preview is
SVT-AV1 preset 4, CRF 14, 10-bit AVIF. All 450 source frames remain 4096×2304,
30 fps and 15 seconds. The background output omits audio.

The preview is high-priority/eager and must finish decoding before the loader
can open, including return visits. The same new first frame is the video poster
and playback fallback; a failed preview offers Retry without revealing an empty
hero or substituting an unrelated old image.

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

Validation: `node scripts/test-aira-home-media.mjs` checks real browser playback,
two natural cycles with no source changes or stalls, and the AVIF fallback with
the MP4 blocked. Screenshots and browser audit stay in `output/aira-home/`.
`node scripts/verify-aira-home-loop.mjs` decodes all 552 frames, checks pixel
continuity at both joins and the wrap, and generates a frame contact sheet in
ignored `output/aira-home-loop/` for visual review.
