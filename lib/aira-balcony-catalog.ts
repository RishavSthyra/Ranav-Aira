import manifest from "@/data/aira-balcony-panos-v2.json";
import registration from "@/data/aira-balcony-plan-points.json";

export type AiraBalcony = (typeof manifest.panoramas)[number];
const byUnit = new Map<string, AiraBalcony[]>();
for (const pano of manifest.panoramas) {
  const entries = byUnit.get(pano.unit) ?? [];
  entries.push(pano); byUnit.set(pano.unit, entries);
}

export function getAiraBalconies(unitNumber: string): readonly AiraBalcony[] {
  return byUnit.get(unitNumber) ?? [];
}

export function getAiraBalconyNodeId(pano: Pick<AiraBalcony, "unit" | "camera">) {
  return `unit_balcony_aira_${pano.unit}_cam${pano.camera}`;
}

export function getAiraBalconyPlanPoints(unitNumber: string, variantId: string) {
  const points = (registration.plans as Record<string, Record<string, number[]>>)[variantId];
  return getAiraBalconies(unitNumber).map(pano => {
    const point = points?.[pano.slot];
    if (!point) throw new Error(`Missing AIRA balcony plan registration: ${unitNumber}/${pano.camera}/${variantId}`);
    return { ...pano, id: getAiraBalconyNodeId(pano), left: point[0], top: point[1],
      label: `Residence ${unitNumber} · Balcony ${pano.direction.toLowerCase().replaceAll("-", " / ")} · Camera ${pano.camera}` };
  });
}

export function getAiraBalconyHref(unitNumber: string, camera: string) {
  if (!getAiraBalconies(unitNumber).some(pano => pano.camera === camera))
    throw new Error(`Camera ${camera} does not belong to AIRA ${unitNumber}`);
  return `/walkthrough?${new URLSearchParams({ project: "aira", unit: unitNumber, balcony: camera })}`;
}
