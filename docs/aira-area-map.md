# AIRA area map

The corrected project pin is **12.9893224, 77.7875641**, resolved from the user's [Google Maps link](https://maps.app.goo.gl/wrFVGSBmcFvJe4t67) on 30 December 2026. `data/map-location.json` is the shared origin for the marker, initial camera, reset, distance calculations and routes. The project-location marker uses the supplied local `/AIRA-by-Ranav-Bronze-Web.png` logo; the navigation-rail logo is separate and unchanged.

## Nearby places

The live map has **99 nearby-first places**: 13 prominent destinations in `data/poi.json` plus 86 mapped places in `data/aira-osm-pois.json`. The corrected origin is near Koraluru/Soukya Road, rather than the previous Whitefield pin 5.44 km to the southwest. Destinations include SOUKYA, Bangalore International Academy Whitefield, Sportonix, Delhi Public School Whitefield, Ujjval World School, Miracle Hospital, RxDx Kadugodi and Whitefield Railway Station.

The initial photo-first relocation kept too many old Whitefield destinations. After the user flagged the empty area around the real pin, geographic proximity took precedence over photography. The selection now includes Karnataka State Warehousing Godown Bus Stop (246 m), the warehousing campus (280 m), Tirumalashettyhalli Police Station (601 m), Soukya Hospital Junction (616 m), Thirumalashettyhalli Cross (768 m), the Soukya Road HP pump (842 m) and Koraluru Bus Stop (932 m). There are 16 places within 2 km, 47 within 3 km and 89 within 4 km; the farthest is 4,635 m away. Previously there were none within 1 km, only 9 within 3 km, and some as far as 9.9 km. Distances are **direct**, not driving distances. All 12 categories and the exact 99-place total remain. No pins have been shifted artificially to make old venues look closer.

`data/aira-map-relocation.json` records the nearby-first policy, explicit selected IDs, category counts, a 4.7 km maximum and minimum local-density thresholds. `data/aira-map-existing-photo-venues.json` is an archive of source identities and provenance, not an instruction to retain all old venues. `data/aira-map-photo-additions.json` records researched photo sources; only selected identities are published. `data/aira-poi-selection.json` is the generated explicit selection. The OSM snapshot contains 6,789 named features around the corrected origin; the builder rejects stale-origin snapshots, missing selected places, incorrect counts, distances outside the selection radius and insufficient local coverage.

The 25 photographed destinations use local AVIF derivatives, resized to fit 960 by 640 without cropping or upscaling. Existing venue-specific images are reused only for their actual venues. Photographs have been visually checked, rejecting stock/astronaut graphics, logos, a DJ promotional image and a wrongly attributed petrol-station photograph. The 74 destinations without an exact verified photograph use the explicit “Photo unavailable” placeholder. They are not excluded just because a farther venue has a photo. No generic or wrong-branch photos are substituted.

All 25 active AVIFs decode successfully; their combined payload is roughly 1.8 MB. Directory images remain lazy-loaded, and no remote photo hotlinks or external Places API key are required at runtime. Sources, photographers, licences and derivative information are published at `/images/poi/credits.html`, linked from the map attribution control; detail cards remain free of per-image captions. Publicly accessible institutional/listing photographs are not automatically licensed for republication: permission is still required for copyright-retained sources. CC BY-SA derivatives retain their original licence.

Distant Sheelavanthana Kere, Nallurahalli and Inner Circle destinations are no longer retained simply for their photographs. The three park selections are Kadugodi Park, Maithri Layout Park and Kadugodi Tree Park; nearby Koralur and Bhaktarahalli lakes are landmarks. Stale review snapshots for removed venues are removed, not reassigned to new ones. No ratings or review totals are invented. The compromised website attached to the mapped New Life Hospital is deliberately omitted.

## Map interface

The existing map layout is unchanged by the relocation: desktop has the filter sidebar and its attached “Explore nearby” directory, while mobile retains its compact filters and expandable place list. All 12 categories start enabled. The directory respects the selected sort; the old photo-first secondary sort no longer pushes nearby unphotographed places below distant photographed ones. Searching, distance filtering, place details and route controls retain their established behavior. The current desktop category grid has two columns; the old four-column leaf-layout expectations do not describe this UI.

The arrival camera uses zoom 15.5 (wider than the old 16.8), pitch 55° and bearing 0°, centred on the corrected project pin. This gives nearby stops and services context rather than showing only the project building. Clicking the project marker can still zoom closer. The marker uses the local AIRA bronze logo. The only additional UI link is “Photo credits” inside the existing map attribution control.

## Rendering performance

Map movement updates React only when crossing the 15.5 clustering boundary, not at every fractional zoom. Cluster paint arrays are stable, and the photo directory is memoized. Route animation lives in its own component, is capped at 30 updates per second and pauses for hidden tabs or reduced-motion preferences. The map canvas caps pixel ratio at 1.5 and disables multisample antialiasing; HTML controls remain at native screen resolution. The existing sidebar styles and rendering policies are not changed by this data update.

`node scripts/test-aira-map-relocation.mjs` verifies the corrected initial camera, all 99 desktop/mobile directory entries, category filtering, local AVIF responses, credits link and absence of page exceptions. The older `test-aira-map-clusters.mjs` also contains obsolete four-column/sidebar/photo-count assertions; it is not the relocation regression. Browser checks use headless software rendering, not a hardware FPS benchmark.

## Clustering behavior

Nearby places cluster within a 60-pixel radius in the zoomed-out area overview. Individual category pins appear at zoom 15.5 and above; clusters no longer remain at close street/building views. The source cluster max zoom is 15, and numbered groups expand on click. This replaces the overly persistent zoom-18 cutoff. All 99 POIs remain in the directory and all 12 categories are enabled initially. Switching marker presentation preserves the selected place and route. OSM attribution is retained in the map attribution control.

`data/aira-nearby-sources.json` records coordinate and photo sources. `data/poi-image-sources.json` additionally records route estimates and snapped road endpoints. Publicly accessible institutional/listing photos are **not automatically licensed for republication**: obtain permission or replace those marked copyright-retained before public launch. CC BY-SA photos retain their author, source and licence attribution; resized AVIF derivatives remain under that licence. Some photos are historic and do not establish present access or venue condition.

## Distances

All 99 directory labels and distance filters consistently use freshly calculated, clearly labelled straight-line distances from the corrected pin, so all selected places are available in the default 0–10 km range. The 13 prominent venues also retain newly fetched OSRM driving estimates and snapped road endpoints in provenance; those longer road distances are not confused with direct-distance filtering. No live-traffic times are invented. Driving routes load on selection only (not for every POI on startup), and are cached. Road snapping and campus entrance locations may affect routes; these are not live-traffic ETAs. Failed routing does not draw an invented road route. The route-cache namespace includes the new origin.

## Maintenance

The complete reproducible workflow is:

```sh
node scripts/import-aira-osm-pois.mjs
node scripts/prepare-aira-location-update.mjs
node scripts/prepare-aira-map.mjs
node scripts/prepare-aira-extra-photos.mjs
node scripts/build-aira-osm-pois.mjs
node scripts/test-aira-map-data.mjs
node scripts/audit-aira-map-photos.mjs
node scripts/test-aira-map-relocation.mjs
```

The relocation script generates source manifests and selection from the nearby-first spec, the source archive and exact OSM identities. It does not infer camera/tour coordinates or touch any panoramas. Set `photosReviewed` only after downloading candidate photographs and visually confirming the exact venue. An unreviewed photograph is never used; a missing active image file blocks publication. A selected venue without verified photography remains visible with “Photo unavailable.” The data regression checks actual OSM coordinates and local-density thresholds, not just total count and photo coverage.

Use `node scripts/build-aira-osm-pois.mjs --candidates` to create a research-only candidate report under ignored `output/aira-map` without changing the live selection. `scripts/research-aira-map-photos.mjs` caches read-only source-page and image research there. Contact sheets from the audit also remain under ignored `output/`, not in the production payload.

Pass venue IDs to the photo-preparation scripts to refresh a source. The main photo generator publishes POI/provenance JSON only after all conversions and route estimates succeed. It requires network access. Existing original assets are not deleted. The browser regression uses headless Chrome with software rendering against localhost:3000; it is not a hardware FPS benchmark.
