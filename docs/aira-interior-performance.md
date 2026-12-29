# Interior panorama performance

The optimization changes client scheduling and startup, not rendered source
quality, CDN delivery, camera coordinates, doorway rules or minimap POIs.

## Startup

AIRA passes an explicit list of already upload-verified indoor and balcony node
IDs to `InteriorPanoWalkthrough`. A complete list allows its first graph and
minimap to render immediately, instead of waiting for every other panorama's
metadata availability probe. The selected panorama still loads and validates
its actual metadata through `PanoAssetStore`; errors remain visible and never
fall back to local media. The first preview retains its high-priority anonymous
CORS preload. No full-resolution images or metadata are embedded in the page.

Legacy/unverified tours keep the existing availability scan. An absent or
incomplete verified-ID list cannot bypass that check. Mode changes validate
the selected mode's node list again.

## Camera and viewer lifecycle

Desktop uses the installed tile adapter's standard sphere resolution of 64,
the same setting already used on phones. Instantiating the actual adapter in
Node verifies 2,048 material groups and 11,904 vertices, versus 8,192 groups and
48,384 vertices at the previous desktop setting of 128. This removes 75% of the
material groups without changing the 16x8 tile grid or source pixel resolution.
It is a geometry/work-budget measurement, not a measured frame-rate increase.

The small navigation rail subscribes to a coalesced camera-position store with
`useSyncExternalStore`. PSV still rotates at its normal rendering cadence.
Yaw/pitch no longer update state in the large tour component, so dragging does
not rerender both minimaps, room menus, signed images and the rest of the UI.
The existing 80ms control refresh and `data-interior-yaw` diagnostic attribute
are preserved; room arrivals publish immediately. Navigation clicks continue
to recheck the live camera, so a stale enabled arrow cannot walk through a wall.

Touch/network changes update motion options with `viewer.setOptions`, rather
than destroying and recreating the renderer and reloading its panorama. Mode,
graph and actual tour configuration changes still recreate the viewer when
necessary. Cleanup cancels pending updates and destroys only the owned viewer.

## Speculative loading

Neighbor warmup waits until the view has been idle for 800ms (1200ms on a slow
or Save-Data connection). Motion invalidates queued/in-flight speculative work;
hidden tabs and foreground transitions start no warmup. Only one warmup worker
runs at a time. Requests already inside the image loader may complete, but a
stale worker cannot enqueue further images. Event listeners and idle timers
are removed on cleanup.

Desktop retains at most two neighboring previews and four prioritized tiles
per neighbor per warmup. Phones use one neighbor and two tiles. Slow/Save-Data
connections warm one preview without speculative high-resolution tiles. These
are prefetch budgets only: the active panorama still uses its original full
resolution and existing antialiasing, without new downsampling or DPR limits.
Warmup uses PSV's existing image cache, not a second viewer or GPU texture bank.

## Verification

```powershell
node node_modules/tsx/dist/cli.mjs --test lib/interior-pano-performance.test.ts lib/aira-interior-panos.test.ts lib/aira-interior-v2.test.ts lib/aira-interior-v3.test.ts lib/aira-balcony-panos.test.ts lib/legacy-interior-config.test.ts lib/unit-interior-tours.test.ts lib/unit-balcony-panos.test.ts lib/interior-minimap-layout.test.ts lib/exterior-tour/pano.test.ts src/lib/signed-assets.test.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-interior-v2-routes.ts
npm run build
```

The focused run passed 67 tests, including cancellation, Strict Mode cleanup,
hidden-tab and overlapping-warmup cases, all AIRA doorway policies, balcony
ownership and unchanged legacy tours. A synthetic batch of 600 camera events
publishes one latest-position control update. This is a scheduling unit test,
not a measured browser FPS improvement.

The final production build passed, including route generation and its TypeScript
check. Focused lint had no errors and three pre-existing unused
dimension/debug-helper warnings in the shared component. HTTP checks passed for
all 60 unit routes, all 80 indoor metadata/previews, 160 sampled tiles, and CORS.
Live browser/frame-time measurements were unavailable because Computer Use
reported an unavailable native pipe and browser access host. No live FPS or
visual-transition timing claim is made from the unit/HTTP checks.
