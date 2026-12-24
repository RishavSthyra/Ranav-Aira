import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { EXTERIOR_MINIMAP_IMAGE_URL, EXTERIOR_MINIMAP_IMAGE_LAYOUT, EXTERIOR_MINIMAP_INFO_POINTS, EXTERIOR_MINIMAP_LOCATIONS } from "../../data/exteriorMinimap";

test("Polyhouse is centred on its metal roof without a guessed panorama destination", async () => {
  assert.equal(EXTERIOR_MINIMAP_IMAGE_URL, "/exterior-masterplan-2026-12.avif");
  const metadata = await sharp("public" + EXTERIOR_MINIMAP_IMAGE_URL).metadata();
  assert.equal(metadata.width, EXTERIOR_MINIMAP_IMAGE_LAYOUT.width);
  assert.equal(metadata.height, EXTERIOR_MINIMAP_IMAGE_LAYOUT.height);
  assert.deepEqual(EXTERIOR_MINIMAP_INFO_POINTS, [
    { id: "polyhouse", name: "Polyhouse", imagePoint: { x: 856.8, y: 446.4 } },
  ]);
  const point = EXTERIOR_MINIMAP_INFO_POINTS[0].imagePoint;
  // Keep the normalized roof position unchanged from the 6400 x 3600 v2 artwork.
  assert(Math.abs(point.x / metadata.width! - 714 / 6400) < 1e-12);
  assert(Math.abs(point.y / metadata.height! - 372 / 3600) < 1e-12);
  assert(!EXTERIOR_MINIMAP_LOCATIONS.some(location => location.id === "polyhouse"));
});

test("information POIs use only an accessible tooltip dot and share the zoom/pan image layer", () => {
  const viewer = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  const start = viewer.indexOf("!isCompact ? EXTERIOR_MINIMAP_INFO_POINTS.map");
  const end = viewer.indexOf(") : null}", start);
  assert(start > 0 && end > start);
  const marker = viewer.slice(start, end);
  assert(marker.includes('role="img"'));
  assert(marker.includes("title={marker.name}"));
  assert(marker.includes("aria-label={marker.name}"));
  assert(marker.includes("tabIndex={0}"));
  assert(marker.includes("marker.imagePoint.x / EXTERIOR_MINIMAP_IMAGE_LAYOUT.width"));
  assert(marker.includes("marker.imagePoint.y / EXTERIOR_MINIMAP_IMAGE_LAYOUT.height"));
  assert(!marker.includes("jumpToAmenity") && !marker.includes("onClick"));
  assert(!marker.includes("<span>{marker.name}</span>"));
  assert(viewer.indexOf("const mapContents = (") < start);
  assert(start < viewer.indexOf("if (isCompact) {", start));
});

test("web minimap has no side legend, shows all showroom POIs and keeps the Polyhouse tooltip", () => {
  const viewer = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8").replace(/\r\n/g, "\n");
  assert(!viewer.includes('aria-label="Exterior points of interest"'));
  assert(!viewer.includes("legendMarkers") && !viewer.includes("entranceLegendIndex"));
  assert(viewer.includes("markers={minimapDots.map("));
  assert(viewer.includes("exteriorMinimapLocationPoint(location)"));
  assert(viewer.includes("viewYaw: location.viewYawDegrees ??"));
  assert(viewer.includes("viewPitch: location.viewPitchDegrees ??"));
  const marker = viewer.slice(viewer.indexOf("!isCompact ? EXTERIOR_MINIMAP_INFO_POINTS.map"), viewer.indexOf("if (isCompact) {"));
  assert(marker.includes("cursor-default"));
  assert(marker.includes("onPointerEnter={() => setHoveredMarkerId(marker.id)}"));
  assert(marker.includes('previewMarkerId === marker.id ? "z-10 scale-[1.65] bg-[#78e89a]"'));
  assert(!viewer.includes("cursor-help"));
});
