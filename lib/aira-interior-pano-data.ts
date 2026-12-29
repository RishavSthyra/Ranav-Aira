import catalog from "@/data/aira-interior-tours.json";
import doorwayRegistration from "@/data/aira-interior-navigation.json";
import { degToRad } from "@/lib/exterior-tour/math";
import type { InteriorDoorwayNavigation } from "@/lib/interior-doorway-navigation";
import floorPlanAssets from "@/data/aira-floor-plan-assets.json";
import { getAiraFloorPlan } from "@/lib/aira-floor-plans";
import { getAiraInteriorStack } from "@/lib/aira-interior-catalog";
import { getAiraInteriorPanoBasePath } from "@/lib/aira-interior-assets";
import type { InteriorPanoMinimapConfig } from "@/components/tour/InteriorPanoWalkthrough";
import type { InteriorDeveloperConfig } from "@/types/developer-config";
import type { InventoryApartment } from "@/types/inventory";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";

export function buildAiraInteriorPanoData(apartment: InventoryApartment, coordinates: ExteriorPanoNodeSource[]) {
  const stack = getAiraInteriorStack(apartment.flatNumber);
  const variant = apartment.specificationGroup ?? "";
  const points = (catalog.planPoints as Record<string, number[][]>)[variant];
  const plan = getAiraFloorPlan(variant);
  const artwork = floorPlanAssets.assets.find(asset => asset.variantId === variant);
  if (!stack || !plan || !artwork || !points) throw new Error(`AIRA interior is not ready for ${apartment.flatNumber}`);
  const byFrame = new Map(coordinates.map(node => [node.frame, node]));
  if (byFrame.size !== coordinates.length) throw new Error(`Duplicate source frames for AIRA ${stack.sourceUnit}`);
  const labels: Record<string, string> = {};
  const pointPositions: NonNullable<InteriorPanoMinimapConfig["pointPositions"]> = {};
  const frameMapping: Array<{ renderFrame: number; sourceFrame: number; sourceId: string; nodeId: string; imageFilename: string }> = [];
  const usedSourceIds = new Set<string>();
  const overrides = (catalog.titleOverrides as Record<string, Record<string, string>>)[stack.stack] ?? {};
  const roomTitles = (catalog.roomTitlesByStack as Record<string, string[]>)[stack.stack] ?? catalog.roomTitles;
  const nodes: ExteriorPanoNodeSource[] = Array.from({ length: stack.count }, (_, index) => {
    const frame = stack.coordinateFrameOverrides?.[index] ?? stack.coordinateStartFrame + index;
    const original = byFrame.get(frame);
    if (!original || ![original.x, original.y, original.z, original.yaw, original.pitch, original.roll].every(Number.isFinite))
      throw new Error(`Missing AIRA ${stack.sourceUnit} coordinate frame ${frame}`);
    const stem = `${stack.imagePrefix}${String(index).padStart(5, "0")}`;
    // A repeated entrance render may explicitly reuse its supplied coordinate.
    // Give the image its own graph ID; never invent an export frame or XYZ.
    const id = usedSourceIds.has(original.id) ? `${original.id}_render${String(index).padStart(5, "0")}` : original.id;
    usedSourceIds.add(original.id);
    labels[id] = overrides[index] ?? roomTitles[index];
    // The return/alternate entrance renders remain selectable, but do not add
    // overlapping dots on top of the main Entrance POI.
    // Render 3 is another kitchen position, not an unrendered utility room.
    const planPoint = points[!stack.pending && index === 3 ? 2 : index];
    if (planPoint) pointPositions[id] = { left: planPoint[0], top: planPoint[1] };
    frameMapping.push({ renderFrame: index, sourceFrame: frame, sourceId: original.id, nodeId: id, imageFilename: `${stem}.png` });
    return { ...original, id, panoId: stem, image_filename: `${stem}.png` };
  });
  const base = getAiraInteriorPanoBasePath(stack.folder, stack.assetRoot);
  const config: InteriorDeveloperConfig = {
    furnishedPanoBasePath: base, bareShellPanoBasePath: base, balconyPanoBasePath: base,
    furnishedNodes: nodes, bareShellNodes: [], balconyNodes: [],
    furnishedInitialNodeId: nodes[0].id,
  };
  const minimap: InteriorPanoMinimapConfig = {
    image: { signed: true, src: plan.previewImage, width: artwork.previewWidth, height: artwork.previewHeight },
    worldBounds: {
      bottomLeft: { x: Math.min(...nodes.map(node => node.x)), y: Math.min(...nodes.map(node => node.y)) },
      topRight: { x: Math.max(...nodes.map(node => node.x)), y: Math.max(...nodes.map(node => node.y)) },
    },
    pointPositions, visibleNodeIds: Object.keys(pointPositions).filter(id =>
      !(stack.pending ? [4, 6, 15] : [3]).some(index => nodes[index]?.id === id)), densePoints: true,
  };
  // Only retain audited links whose images actually exist in the chosen set.
  const registeredLinks = stack.pending ? [] : doorwayRegistration.links.filter(link =>
    link.from < nodes.length && link.to < nodes.length);
  // Duplicate entrance images are explicit selector choices, not competing
  // forward destinations. They can still walk out into the living room.
  for (let index = 14; !stack.pending && index < nodes.length; index++) registeredLinks.push({
    ...doorwayRegistration.links[0], from: index,
  });
  const doorwayNavigation: InteriorDoorwayNavigation = {
    links: registeredLinks.map(link => ({ fromId: nodes[link.from].id, toId: nodes[link.to].id,
      yawDegrees: link.yaw, halfWidthDegrees: link.halfWidth, arrivalYawDegrees: link.arrivalYaw })),
    defaultViews: Object.fromEntries(nodes.map((node, index) => [node.id,
      { yaw: stack.pending ? 0 : degToRad(doorwayRegistration.defaultYawDegrees[index]), pitch: 0 }])),
    maxPitchDegrees: doorwayRegistration.maxPitchDegrees,
    turnStepDegrees: doorwayRegistration.turnStepDegrees,
  };
  const allowed = new Set(registeredLinks.map(({ from, to }) => [from, to].sort((a, b) => a - b).join(":")));
  const additionalNavigationPairs: Array<[string, string]> = [...allowed].map(key => {
    const [a, b] = key.split(":").map(Number);
    return [nodes[a].id, nodes[b].id];
  });
  const blockedNavigationPairs: Array<[string, string]> = [];
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
    if (!allowed.has(`${a}:${b}`)) blockedNavigationPairs.push([nodes[a].id, nodes[b].id]);
  }
  return { config, minimap, labels, frameMapping, doorwayNavigation, additionalNavigationPairs, blockedNavigationPairs,
    interiorPending: stack.pending };
}
