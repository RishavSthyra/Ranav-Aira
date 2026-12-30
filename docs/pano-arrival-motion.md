# Panorama forward-travel crossfade

The exterior, clubhouse and interior React viewers use their existing panorama
crossfade plus a short forward-travel approximation on scene changes. No
Google Maps API or user-supplied reference implementation is used.

`lib/pano-arrival-motion.ts` preserves the exact intended yaw and pitch from
the first frame. There is no arrival turn or zoom animation. Desktop crossfades
take 560 ms; coarse-pointer/small screens use 420 ms and lighter travel.
Exterior/clubhouse idle autorotation is disabled too. Deliberate drag, gyro and
directional view controls remain available.

`lib/pano-travel-renderer.ts` uses PSV's public custom-renderer hook. During the
native crossfade, the outgoing spherical image shell advances in the viewing
direction, while the incoming shell settles forward into its calibrated
position. The incoming preview's opacity drives both offsets, so motion starts
only when the incoming image is ready and ends with the existing crossfade.
This approximates a forward step with still images; without depth maps it does
not reconstruct Street View's depth-based geometry or true camera translation.
Only the two panorama roots move during drawing. Transforms are restored in a
finally block before tile culling or picking can see them. No UI or markers are
scaled, no private viewer fields are accessed, and the exterior draw-group
batching renderer is preserved. The incoming offset ends at exactly zero.

`components/tour/usePanoArrivalMotion.ts` owns the lifecycle and preferences.
Pointer/touch input, wheel, keyboard, a hidden tab, a newer navigation request,
preference changes and unmount cancel the owned effect. Cancelled/stale loads
cannot restart it. There is no new interval, frame loop, frame-by-frame React
state, extra viewer, image download or texture copy for this effect.

First views fade from the existing black stage when the preview is ready; the
exterior/clubhouse waits for its existing branded preloader to finish. Reduced
motion uses a short 120 ms crossfade with no travel. Balcony
boundaries keep their no-blend safety policy and view-limit guards: the newly
constrained image fades in, without either travel or a turn across its bounds.
CDN paths, labels, POIs, graph coordinates and intent-gated doorway choices are
unchanged.

Run `npx tsx --test lib/pano-arrival-motion.test.ts lib/pano-travel-renderer.test.ts` for view calibration,
mobile/reduced-motion behavior, stale completion cancellation, failure cleanup
and integration checks.
