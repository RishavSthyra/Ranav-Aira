import manifest from "@/data/interior-bareshell-48-plans-v2/manifest.json";
import { resolveMappedApartment, type MappedApartment } from "@/lib/floor-plan-mapping";

export type BareShellPlanRecord = (typeof manifest.plans)[number];
export type UnitInteriorTour = {
  apartment: MappedApartment;
  furnishedTour: "3bhk" | "3-5bhk" | "4bhk" | null;
} & ({ kind: "existing-furnished-and-bare-shell"; plan: null } | {
  kind: "unit-bare-shell";
  plan: BareShellPlanRecord;
});

// Every apartment uses its matching v2 bare-shell layout. Original furnished
// 3 BHK views are still composed separately by UnitInteriorWalkthroughPage.
const plansByVariant = new Map<string, BareShellPlanRecord>();
for (const plan of manifest.plans) {
  const match = /^([A-D])-(?:G|\d+)(\d{2})$/.exec(plan.representativeUnit);
  if (!match) throw new Error(`Invalid interior representative unit: ${plan.planId}`);
  const [, tower, flat] = match;
  // The supplied C-03 and C-04 exports share the exact same layout/orientation.
  const flats = tower === "C" && flat === "03" ? ["03", "04"] : [flat];
  for (const number of flats) {
    const key = `${tower}:${number}:${plan.floorVariant}`;
    if (plansByVariant.has(key)) throw new Error(`Duplicate interior plan: ${key}`);
    plansByVariant.set(key, plan);
  }
}

export function resolveUnitInteriorTour(options: {
  tower: string;
  floor: string | number;
  flatNumber: string;
}): UnitInteriorTour | null {
  // Always resolve the canonical schedule, not stale cached BHK/floorRange fields.
  const apartment = resolveMappedApartment(options);
  if (!apartment) return null;
  const key = `${apartment.towerCode}:${apartment.flat}:${apartment.floorRange}`;
  const plan = plansByVariant.get(key);
  if (!plan) throw new Error(`Missing unit-specific interior plan: ${key}`);
  if (plan.configuration.toUpperCase() !== apartment.unitType.toUpperCase()) {
    throw new Error(`Interior configuration differs from unit schedule: ${key}`);
  }
  const furnishedTour = apartment.bhk === 3 ? "3bhk" : apartment.bhk === 3.5 ? "3-5bhk" : apartment.bhk === 4 ? "4bhk" : null;
  return { apartment, kind: "unit-bare-shell", plan, furnishedTour };
}
