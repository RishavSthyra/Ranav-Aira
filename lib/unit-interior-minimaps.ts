import assets from "@/data/unit-plan-assets.json";
import registrations from "@/data/unit-interior-minimaps.json";
import { resolveLatestUnitPlan } from "@/lib/unit-plan-assets";
import type { BareShellPlanRecord } from "@/lib/unit-interior-tours";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import type { InteriorPanoMinimapConfig } from "@/components/tour/InteriorPanoWalkthrough";

export function getUnitInteriorMinimap(record: BareShellPlanRecord, nodes: ExteriorPanoNodeSource[]): InteriorPanoMinimapConfig {
  const tower = record.representativeUnit[0], flat = record.representativeUnit.slice(-2);
  const asset = assets.assets.find(asset => asset.tower === tower && asset.flats.includes(flat) && asset.floorRange === record.floorVariant);
  const registration = registrations.plans[record.planId as keyof typeof registrations.plans];
  const plan = resolveLatestUnitPlan(tower, flat, record.floorVariant);
  if (!asset || !registration || !plan || registration.imageR2Key !== asset.r2Key) {
    throw new Error(`Missing matching unit-plan minimap registration: ${record.planId}`);
  }
  return {
    image: { signed: true, src: plan.image, width: asset.width, height: asset.height },
    worldBounds: {
      bottomLeft: { x: Math.min(...nodes.map(node => node.x)), y: Math.min(...nodes.map(node => node.y)) },
      topRight: { x: Math.max(...nodes.map(node => node.x)), y: Math.max(...nodes.map(node => node.y)) },
    },
    coordinateProjection: registration.coordinateProjection,
    visibleNodeIds: nodes.map(node => node.id),
  };
}
