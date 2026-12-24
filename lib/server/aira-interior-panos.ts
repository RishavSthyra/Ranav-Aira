import "server-only";
import unit101 from "@/data/UNIT 101/typical floors 02-12_interior pano_pano_walkthrough_data.json";
import unit102 from "@/data/UNIT 102/typical floors 02-12_interior pano_pano_walkthrough_data.json";
import unit103 from "@/data/UNIT 103/typical floors 02-12_interior pano_pano_walkthrough_data.json";
import unit104 from "@/data/UNIT 104/typical floors 02-12_interior pano_pano_walkthrough_data.json";
import unit105 from "@/data/UNIT 105/typical floors 02-12_interior pano_pano_walkthrough_data.json";
import { getAiraInventoryApartments } from "@/lib/aira-unit-inventory";
import { getAiraInteriorStack } from "@/lib/aira-interior-catalog";
import { buildAiraInteriorPanoData } from "@/lib/aira-interior-pano-data";
import { withAiraBalconies } from "@/lib/aira-balcony-panos";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";

const sources: Record<string, ExteriorPanoNodeSource[]> = { "101": unit101, "102": unit102, "103": unit103, "104": unit104, "105": unit105 };

export function loadAiraInteriorTour(unitNumber: string) {
  const stack = getAiraInteriorStack(unitNumber);
  const apartment = stack && getAiraInventoryApartments().find(unit => unit.flatNumber === unitNumber);
  if (!apartment || !stack) return null;
  return { apartment, ...withAiraBalconies(buildAiraInteriorPanoData(apartment, sources[stack.sourceUnit]), apartment) };
}
