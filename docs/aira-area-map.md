# AIRA area map

The project pin is **12.9676728, 77.7424932**, resolved from the supplied Google Maps link on 22 December 2026. `data/map-location.json` is the shared origin for the marker, initial camera, reset, distance calculations and routes. The project-location marker uses the supplied local `/AIRA-by-Ranav-Bronze-Web.png` logo; the navigation-rail logo is separate and unchanged.

## Nearby places

The live map has **99 selected places**: the 20 photo-backed venues in `data/poi.json` plus 79 mapped places in `data/aira-osm-pois.json`. The duplicate Sheelavathana Kere landmark was removed at the user's request; Sheelavanthana Kere Park remains with its photo. All 12 categories are enabled on first load. `Clear All` deselects them; the category controls restore them. The nearby panel contains only place rows, without a heading, search field or summary copy. Photo-backed places appear first, preserving the chosen sort order within each group. Category and distance filters still apply. Transit retains the internal `bus_stop` category key; shopping and healthcare include shops and clinics, not only malls and hospitals.

`data/aira-poi-selection.json` is the explicit 99-place selection limit, covering the user's screenshot examples and a balance of useful destinations. The larger raw OSM research snapshot is not imported by the app. `node scripts/build-aira-osm-pois.mjs` regenerates only the selected 79, with a hard count check, so rebuilding cannot republish thousands of places or restore the removed duplicate. OSM-derived data is attributed to OpenStreetMap contributors under ODbL; sources and import details are in `data/aira-poi-coverage.json`.

The original 20 venues retain their photos served locally as AVIF. Additional verified venue images are recorded in `data/aira-extra-photo-sources.json` and merged into the mapped dataset by the builder. Originals are resized to fit 960 by 640 without cropping or upscaling (quality 55 for the original batch, 52 for additional photos). Images load lazily in the directory; source images are not hotlinked. Per-image credit/processing captions were removed from desktop and mobile detail cards at the user's request. Source, photographer and licence records remain in the data files; required public attribution must be addressed before publication.

`data/aira-poi-coverage.json` records the exact photographed-place count and remaining missing-photo IDs/names. Unverified branch photos, generic advertising banners and inaccessible downloads are not published. These locations remain on the map and show an explicit photo-unavailable placeholder. The user has confirmed that no photo folder or Places API key is available; public-source image coverage is incomplete.

## Map interface

The arrival camera opens directly in 3D at zoom 16.8, pitch 55° and bearing 0°, centred on AIRA. Reset/reopen returns to this neighbourhood camera. The style selector still offers flat illustrated and Carto alternatives; camera mode changes wait for the map to load rather than relying on a startup timer.

The desktop map uses two rounded cream panels (`MapDiscoveryPanel.tsx` and its scoped CSS module), retaining the masterplan's cream/copper palette and magnolia engraving. The original uppercase Filters header has clear, collapse and close controls, without a pill background. Categories use a shared desktop/mobile four-column leaf grid with labels below fine outline icons. Selected leaves have muted copper shading and ivory icons; unselected leaves are pale peach. Category hover motion and transitions are intentionally absent. Paired distance/sort controls remain below. At the user's request, the earlier photo-led directory is restored: larger asymmetrically rounded images, serif place names, uppercase category labels and fine dividers instead of boxed cards. The oversized green field-guide masthead stays removed. Rows are shared between desktop and mobile. The directory remains free of search and summary copy, with verified-photo places first. Existing category, distance, sort, map-style, route and close/reopen behavior is retained. The panel is capped at 448 CSS pixels, with compact-height adjustments for laptops and a separate collapsible mobile list.

The palette and artwork come from `MasterPlanFilters.module.css` and `public/illustrations/aira-magnolia-sketch.webp`; the masterplan itself is unchanged.

Selected-place details use the same cream/copper palette, warm brown headings and copper directions button. Floating details and mobile list panels explicitly use absolute positioning; only the filter/directory containers use relative positioning. Browser regression checks cover card bounds at laptop, large desktop, tablet and phone sizes so the shared panel skin cannot push them behind the left navigation again.

## Rendering performance

Map movement updates React only when crossing the 15.5 clustering boundary, not at every fractional zoom. Cluster paint arrays are stable, and the photo directory is memoized. Route animation lives in its own component, is capped at 30 updates per second and pauses for hidden tabs or reduced-motion preferences. The map canvas caps pixel ratio at 1.5 and disables multisample antialiasing; HTML controls remain at native screen resolution. Nearly opaque cream panels retain their colours and illustrations without a live backdrop blur over the moving map.

Run `$env:PROFILE_MAP='1'; node scripts/test-aira-map-clusters.mjs` in PowerShell for zoom style-write counters and deterministic route-animation checks. Add `$env:MAP_TEST_DPR='2'` to exercise the high-DPI cap. These checks use headless software rendering, not a hardware FPS benchmark.

## Clustering behavior

Nearby places cluster within a 60-pixel radius in the zoomed-out area overview. Individual category pins appear at zoom 15.5 and above; clusters no longer remain at close street/building views. The source cluster max zoom is 15, and numbered groups expand on click. This replaces the overly persistent zoom-18 cutoff. All 99 POIs remain in the directory and all 12 categories are enabled initially. Switching marker presentation preserves the selected place and route. OSM attribution is retained in the map attribution control.

`data/aira-nearby-sources.json` records coordinate and photo sources. `data/poi-image-sources.json` additionally records route estimates and snapped road endpoints. Publicly accessible institutional/listing photos are **not automatically licensed for republication**: obtain permission or replace those marked copyright-retained before public launch. CC BY-SA photos retain their author, source and licence attribution; resized AVIF derivatives remain under that licence. Some photos are historic and do not establish present access or venue condition.

## Distances

The original 20 places have OSRM driving estimates. Additional places initially display clearly labelled direct distances, with no invented travel times. Driving routes load on selection only (not for every POI on startup), and are cached. Road snapping and campus entrance locations may affect routes; these are not live-traffic ETAs. Failed routing does not draw an invented road route. The route-cache namespace includes the new origin.

## Maintenance

After editing the curated source list:

```sh
node scripts/prepare-aira-map.mjs
node scripts/test-aira-map-data.mjs
```

Pass venue IDs to refresh an existing image, for example `node scripts/prepare-aira-map.mjs 305`. The generator publishes the POI/provenance JSON only after every image and route succeeds. It requires network access and does not delete the previous project's unused assets.

For additional POI photos:

```sh
node scripts/prepare-aira-extra-photos.mjs
node scripts/build-aira-osm-pois.mjs
node scripts/test-aira-map-data.mjs
node scripts/test-aira-map-clusters.mjs
```

Pass an ID to the extra-photo script to download/refresh a candidate for visual review. Set `reviewed: true` only after confirming the exact venue/branch. Normal runs skip unreviewed candidates. The builder rejects missing files for approved photos. The browser check uses installed Chrome and localhost:3000; screenshots are saved to a temporary folder.
