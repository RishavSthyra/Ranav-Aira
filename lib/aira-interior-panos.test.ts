import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import catalog from "../data/aira-interior-tours.json";
import { getAiraInventoryApartments } from "./aira-unit-inventory";
import { getAiraInteriorStack, hasAiraInteriorTour, getAiraInteriorHref } from "./aira-interior-catalog";
import { buildAiraInteriorPanoData } from "./aira-interior-pano-data";
import { buildWalkthroughHref, getWalkthroughTour } from "./walkthrough";
import { buildInteriorTourGraph } from "./interior-balcony-graph";
import { getConnectedNavigationCandidates, getNavigationPairKey } from "./interior-navigation";
import { getDoorwayArrivalView, getDoorwayForwardLink, getDoorwayForwardHalfWidthDegrees, getDoorwayTurnYaw } from "./interior-doorway-navigation";
import { degToRad, wrapAngleRad } from "./exterior-tour/math";
import doorwayRegistration from "../data/aira-interior-navigation.json";
import { PanoAssetStore } from "./exterior-tour/pano";
import { AIRA_INTERIOR_PANO_BASE_PATH, getAiraInteriorPanoBasePath } from "./aira-interior-assets";
import type { ExteriorPanoNodeSource, PanoMeta } from "./exterior-tour/types";

const uploadedMeta: PanoMeta = {
  width: 8640, height: 4320, cols: 16, rows: 8, tileWidth: 540,
  tileHeight: 540, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
};

const apartments = getAiraInventoryApartments();
const loadCoordinates = (unit: string): ExteriorPanoNodeSource[] => JSON.parse(readFileSync(
  `data/UNIT ${unit}/typical floors 02-12_interior pano_pano_walkthrough_data.json`, "utf8"));
const build = (unit: string) => {
  const apartment = apartments.find(value => value.flatNumber === unit)!;
  const stack = getAiraInteriorStack(unit)!;
  return buildAiraInteriorPanoData(apartment, loadCoordinates(stack.sourceUnit));
};

test("all 60 AIRA flats resolve to their own numbered stack with supplied indoor images", () => {
  assert.equal(apartments.filter(unit => hasAiraInteriorTour(unit.flatNumber)).length, 60);
  for (const unit of apartments) {
    assert.equal(hasAiraInteriorTour(unit.flatNumber), true, unit.title);
    assert.equal(buildWalkthroughHref({ apartment: unit }), getAiraInteriorHref(unit.flatNumber));
    assert.equal(getWalkthroughTour(new URLSearchParams(buildWalkthroughHref({ apartment: unit }).split("?")[1])), null);
    assert.equal(getAiraInteriorStack(unit.flatNumber)?.sourceUnit, `1${unit.flatNumber.slice(-2)}`);
    assert.equal(getAiraInteriorStack(unit.flatNumber)?.pending, false);
  }
  for (const unit of ["005", "0101", "1301", "0", "101junk", "__proto__"])
    assert.equal(getAiraInteriorStack(unit), null);
});

test("every rendered pano matches its own folder and explicit non-stationary export window", () => {
  let count = 0;
  for (const stack of catalog.stacks) {
    const data = build(stack.sourceUnit);
    const coordinates = loadCoordinates(stack.sourceUnit);
    assert.equal(data.config.furnishedNodes.length, stack.count);
    assert.deepEqual(data.config.bareShellNodes, []);
    assert.equal(data.config.furnishedInitialNodeId, data.config.furnishedNodes[0].id);
    assert.equal(data.config.furnishedPanoBasePath, getAiraInteriorPanoBasePath(stack.folder, stack.assetRoot));
    assert.equal(decodeURIComponent(new URL(data.config.furnishedPanoBasePath).pathname),
      `/RANAV/AIRA/Panos/aira-interior-panos-v2/${stack.folder}`);
    data.config.furnishedNodes.forEach((node, index) => {
      const sourceFrame = (stack.coordinateFrameOverrides as Record<string, number> | undefined)?.[index] ?? stack.coordinateStartFrame + index;
      const original = coordinates.find(value => value.frame === sourceFrame)!;
      for (const key of ["frame", "x", "y", "z", "yaw", "pitch", "roll", "forward_vector", "right_vector", "left_vector"] as const)
        assert.deepEqual(node[key], original[key], `${stack.stack}/${index}/${key}`);
      assert.equal(node.id, stack.stack === "05" && index === 16 ? `${original.id}_render00016` : original.id);
      assert.equal(node.panoId, `${stack.imagePrefix}${String(index).padStart(5, "0")}`);
      assert.equal(data.frameMapping[index].sourceId, original.id);
      assert.equal(data.frameMapping[index].nodeId, node.id);
      assert(data.labels[node.id] && !data.labels[node.id].includes("Line213"));
      count++;
    });
    assert(new Set(data.config.furnishedNodes.map(node => `${node.x},${node.y}`)).size > 10);
  }
  assert.equal(count, 80);
});

test("first and typical minimaps use each flat's actual AIRA preview and independently registered POIs", () => {
  for (const unit of apartments.filter(value => !getAiraInteriorStack(value.flatNumber)?.pending)) {
    const data = build(unit.flatNumber);
    const image = data.minimap.image;
    assert("signed" in image);
    assert.equal(image.src, unit.floorPlanPreviewImage);
    assert(image.width > 0 && image.height > 0);
    assert.equal(data.minimap.visibleNodeIds?.length, 13);
    assert(!data.minimap.visibleNodeIds?.includes(data.config.furnishedNodes[3].id), "Do not put a false Utility POI on an unrendered room");
    assert.deepEqual(data.minimap.pointPositions?.[data.config.furnishedNodes[3].id],
      data.minimap.pointPositions?.[data.config.furnishedNodes[2].id]);
    const nodes = new Set(data.config.furnishedNodes.map(node => node.id));
    for (const [id, position] of Object.entries(data.minimap.pointPositions!)) {
      assert(nodes.has(id));
      assert(data.labels[id]);
      assert(position.left > 0 && position.left < 100 && position.top > 0 && position.top < 100);
    }
  }
  for (const ending of ["01", "02", "03", "05"]) {
    assert.notDeepEqual(Object.values(build(`1${ending}`).minimap.pointPositions!),
      Object.values(build(`2${ending}`).minimap.pointPositions!));
  }
  assert.equal(build("104").minimap.image.src, build("1204").minimap.image.src);
  assert.equal(build("104").labels[build("104").config.furnishedNodes[12].id], "Shared bathroom alternate view");
});

test("explicit room links reach all supplied views, including same-position entrance alternatives", () => {
  for (const stack of catalog.stacks) {
    const data = build(stack.sourceUnit);
    const graph = buildInteriorTourGraph(data.config.furnishedNodes);
    const blocked = new Set(data.blockedNavigationPairs.map(pair => getNavigationPairKey(...pair)));
    const visited = new Set<string>();
    const queue = [graph.nodes[0].id];
    while (queue.length) {
      const id = queue.pop()!;
      if (visited.has(id)) continue;
      visited.add(id);
      queue.push(...getConnectedNavigationCandidates(graph, graph.byId[id], blocked, data.additionalNavigationPairs).map(node => node.id));
    }
    assert.equal(visited.size, stack.count);
    assert(getConnectedNavigationCandidates(graph, graph.nodes[0], blocked, data.additionalNavigationPairs).length > 0);
  }
});

test("all five interiors follow rendered kitchen, bedroom and bathroom openings, not nearby export cameras", () => {
  for (const unit of ["401", "402", "403", "404", "405"]) {
    const data = build(unit);
    const id = (frame: number) => data.config.furnishedNodes[frame].id;
    const at = (frame: number, yaw: number, pitch = 0) => getDoorwayForwardLink(data.doorwayNavigation,
      id(frame), { yaw: degToRad(yaw), pitch: degToRad(pitch) });
    assert.equal(at(1, -13)?.toId, id(2), "The narrow opening left of the kitchen wall goes to Kitchen");
    for (const yaw of [-40, -26, 0, 8, 14])
      assert.equal(at(1, yaw)?.toId, id(2), "Looking generally toward the kitchen no longer requires an exact aim");
    assert.equal(at(1, 0, -40)?.toId, id(2), "A normal downward glance should not disable walking");
    assert.equal(at(1, 43)?.toId, id(6), "The different door on its right goes to Master bedroom");
    assert.equal(at(2, -147)?.toId, id(1), "Kitchen exits through its open passage");
    assert.equal(at(4, 160)?.toId, id(6), "Approach the master-bedroom doorway without leaving sideways");
    assert.equal(at(6, 2)?.toId, id(7), "Cross into dining only when facing its opening");
    assert.equal(at(7, 134)?.toId, id(6));
    assert.equal(at(7, 9)?.toId, id(8));
    assert.equal(at(11, -24)?.toId, id(12));
    assert.equal(at(12, -174)?.toId, id(11), "Common bathroom returns to corridor, not Bedroom 3");
    assert.equal(at(13, -174)?.toId, id(11));
    assert.equal(data.labels[id(3)], "Kitchen alternate view");
    for (const [frame, yaw] of [[1,-55],[2,-90],[2,90],[4,0],[6,90],[8,90],[9,0],[10,0],[11,70],[12,-90],[13,90]]) {
      if (frame >= data.config.furnishedNodes.length) continue;
      assert.equal(at(frame, yaw), null, `${unit}, render ${frame}: facing a wall/mirror/closed door at ${yaw}`);
    }
    assert.equal(at(1, -13, 60), null, "Looking at ceiling cannot walk through a doorway");
    assert.equal(at(1, -13, -60), null, "Looking at floor cannot walk through a doorway");
    assert.equal(at(1, Number.NaN), null);
  }
});

test("all five interiors have forgiving forward sectors while side/behind-camera views stay blocked", () => {
  for (const stack of catalog.stacks) {
    const { doorwayNavigation: navigation, config } = build(stack.sourceUnit);
    const ids = new Set(config.furnishedNodes.map(node => node.id));
    for (const link of navigation.links) {
      assert(ids.has(link.fromId) && ids.has(link.toId));
      assert(link.halfWidthDegrees >= 8 && link.halfWidthDegrees <= 20);
      assert.equal(getDoorwayForwardLink(navigation, link.fromId,
        { yaw: degToRad(link.yawDegrees), pitch: 0 })?.toId, link.toId);
    }
    for (const node of config.furnishedNodes) {
      assert(navigation.links.some(link => link.fromId === node.id), `${node.id}: no explicit exit`);
      for (let degrees = -180; degrees < 180; degrees++) {
        const result = getDoorwayForwardLink(navigation, node.id, { yaw: degToRad(degrees), pitch: 0 });
        if (!result) continue;
        const difference = Math.abs(wrapAngleRad(degToRad(degrees - result.yawDegrees)));
        assert(difference <= degToRad(getDoorwayForwardHalfWidthDegrees(result)) + 1e-8, "Stay within the forgiving forward sector");
        assert(difference <= degToRad(36) + 1e-8, "Never reuse the legacy 90-degree half-plane policy");
        const nearest = Math.min(...navigation.links.filter(link => link.fromId === node.id)
          .map(link => Math.abs(wrapAngleRad(degToRad(degrees - link.yawDegrees)))));
        assert(Math.abs(difference - nearest) < 1e-8, "Do not jump to a farther doorway instead of the one being faced");
      }
    }
    const visited = new Set<string>();
    const queue = [config.furnishedNodes[0].id];
    while (queue.length) {
      const current = queue.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      queue.push(...navigation.links.filter(link => link.fromId === current).map(link => link.toId));
    }
    config.furnishedNodes.forEach((node, frame) => {
      if (!doorwayRegistration.alternateFrames.includes(frame)) assert(visited.has(node.id), `Primary view ${frame} disconnected`);
    });
  }
});

test("arrival headings are render-calibrated and side/back controls turn without selecting another room", () => {
  const { doorwayNavigation: navigation, config } = build("401");
  for (const link of navigation.links) {
    const arrived = getDoorwayArrivalView(navigation, link.fromId, link.toId,
      { yaw: degToRad(link.yawDegrees + 3), pitch: degToRad(2) });
    assert(Math.abs(wrapAngleRad(arrived.yaw - degToRad(link.arrivalYawDegrees + 3))) < 1e-8);
    assert.equal(arrived.pitch, degToRad(2));
  }
  assert(Math.abs(getDoorwayTurnYaw(navigation, 0, "left") - degToRad(-15)) < 1e-8);
  assert(Math.abs(getDoorwayTurnYaw(navigation, 0, "right") - degToRad(15)) < 1e-8);
  assert(Math.abs(Math.cos(getDoorwayTurnYaw(navigation, 0, "backward")) + 1) < 1e-8);
  const diningArrival = getDoorwayArrivalView(navigation, config.furnishedNodes[6].id,
    config.furnishedNodes[7].id, { yaw: degToRad(-8), pitch: 0 });
  assert(Math.abs(diningArrival.yaw - degToRad(70)) < 1e-8,
    "Manual browser audit: arriving in dining faces its table/living aisle, not the window-side wall");
  const viewer = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  assert.match(viewer, /links: doorwayNavigation \? \[\]/, "No hidden legacy arrow bypass");
  assert.match(viewer, /getDoorwayForwardLink\(doorwayNavigation, source.id, position\)/, "Clicks recheck the live camera");
  assert.match(viewer, /intent === "walk"/);
  assert.match(viewer, /Turn left/);
  assert.doesNotMatch(viewer, /speed: "90deg\/s"/, "Installed PSV expects a supported speed unit or millisecond duration");
  assert.match(readFileSync("components/tour/AiraInteriorWalkthroughPage.tsx", "utf8"), /doorwayNavigation=\{tour.doorwayNavigation\}/);
});

test("cloud interior metadata, previews and tiles resolve directly without private signing or local fallback", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async input => {
    const url = String(input);
    assert(url.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`), url);
    requests++;
    assert(url.endsWith("/meta.json"));
    return Response.json(uploadedMeta);
  };
  try {
    for (const stack of catalog.stacks.filter(stack => !stack.assetRoot)) {
      const data = build(stack.sourceUnit);
      const source = data.config.furnishedNodes[0];
      const store = new PanoAssetStore(data.config.furnishedPanoBasePath);
      const pano = await store.getPanorama(source.panoId!, true);
      assert(pano.previewUrl.endsWith(`${source.panoId}/preview.jpg`));
      assert(typeof pano.panorama !== "string");
      assert(pano.panorama.tileUrl(15, 7)?.endsWith("/tiles/tile_15_7.jpg"));
      assert(pano.previewUrl.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`));
      const urls = await store.getSignedTileUrlMap(source.panoId!, pano.meta);
      assert.equal(Object.keys(urls).length, 128);
      assert(Object.values(urls).every(url => url.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`)));
      assert.equal(await store.getPanorama(source.panoId!, true), pano);
    }
    assert.equal(requests, 3);
  } finally { globalThis.fetch = originalFetch; }
});

test("a missing cloud interior surfaces an error instead of silently loading local files", async (context) => {
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: unknown) => {
    const url = String(input);
    assert(url.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`));
    requests.push(url);
    return new Response("Unavailable", { status: 503 });
  });
  const data = build("401");
  const store = new PanoAssetStore(data.config.furnishedPanoBasePath);
  await assert.rejects(store.getPanorama(data.config.furnishedNodes[0].panoId!), /Failed to load pano meta/);
  assert.equal(requests.length, 1);
});

test("AIRA hides the room selector and walking hint while retaining minimap and arrow navigation", () => {
  const page = readFileSync("components/tour/AiraInteriorWalkthroughPage.tsx", "utf8");
  assert.match(page, /showPointNavigation=\{false\}/);
  assert.doesNotMatch(page, /pointNavigationTitle=/);
  assert.match(page, /showMinimap/);
  const viewer = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  assert.doesNotMatch(viewer, /Face an opening to walk · arrows turn your view/);
  assert.doesNotMatch(viewer, /`Forward to \$\{forwardRoomLabel\}`/);
  assert.match(viewer, /interior-direction-rail/);
  assert.match(viewer, /Move forward to \$\{forwardRoomLabel\}/);
});

test("AIRA routing branches before legacy worker/database resolution and preserves guided-room controls", () => {
  const page = readFileSync("components/tour/UnitInteriorWalkthroughPage.tsx", "utf8");
  assert(page.indexOf("return <AiraInteriorWalkthroughPage") < page.indexOf("const tour = getWalkthroughTour"));
  const aira = readFileSync("components/tour/AiraInteriorWalkthroughPage.tsx", "utf8");
  assert.match(aira, /forceFurnished/);
  assert.match(aira, /showDeveloperInfo=\{false\}/);
  assert.match(aira, /showModeToggle=\{false\}/);
  const panel = readFileSync("components/SelectedFlatDetailsPanel.tsx", "utf8");
  assert.match(panel, /!hasAiraInteriorTour\(apartment.flatNumber\)/);
});
