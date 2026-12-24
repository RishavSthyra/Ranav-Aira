import type { InventoryApartment, TowerType } from "@/types/inventory";
import { resolveUnitInteriorTour } from "@/lib/unit-interior-tours";
import { getAiraInteriorHref } from "@/lib/aira-interior-catalog";

type SearchParamsLike = {
  get: (name: string) => string | null;
};

export type WalkthroughMode = "furnished" | "bare-shell";

export type WalkthroughContext = {
  apartmentId: string | null;
  flatNumber: string | null;
  tower: TowerType | null;
  floorLabel: string | null;
  bhk: number | null;
};

export function buildWalkthroughHref(options?: {
  apartment?: Pick<
    InventoryApartment,
    "id" | "flatNumber" | "tower" | "floorLabel" | "bhk"
  > & Pick<Partial<InventoryApartment>, "projectId">;
  mode?: WalkthroughMode;
}) {
  if (options?.apartment?.projectId === "aira" || options?.apartment?.id.startsWith("aira-")) {
    return getAiraInteriorHref(options.apartment.flatNumber);
  }
  const params = new URLSearchParams();

  const tour = options?.apartment ? resolveUnitInteriorTour({
    tower: options.apartment.tower, floor: options.apartment.floorLabel,
    flatNumber: options.apartment.flatNumber,
  }) : null;
  if (options?.mode === "bare-shell" || (tour?.kind === "unit-bare-shell" && !tour.furnishedTour)) {
    params.set("mode", "bare-shell");
  }

  if (options?.apartment) {
    params.set("apartmentId", options.apartment.id);
    params.set("flatNumber", options.apartment.flatNumber);
    params.set("tower", options.apartment.tower);
    params.set("floorLabel", options.apartment.floorLabel);
    params.set("bhk", String(options.apartment.bhk));
  }

  const query = params.toString();
  return query ? `/walkthrough?${query}` : "/walkthrough";
}

export function getWalkthroughMode(searchParams: SearchParamsLike): WalkthroughMode {
  return searchParams.get("mode") === "bare-shell" ? "bare-shell" : "furnished";
}

export function getWalkthroughTour(searchParams: SearchParamsLike) {
  // AIRA has an isolated resolver; never resolve it through TULA's Tower A IDs.
  if (searchParams.get("project") === "aira" || searchParams.get("apartmentId")?.startsWith("aira-")) return null;
  const context = getWalkthroughContext(searchParams);
  const hasUnitContext = ["apartmentId", "flatNumber", "tower", "floorLabel"]
    .some((key) => searchParams.get(key) !== null);
  // Legacy/bookmarked demo URLs explicitly represent C-604, never a fallback
  // for an unknown or partially specified unit.
  if (!hasUnitContext) {
    return resolveUnitInteriorTour({ tower: "C", floor: 6, flatNumber: "04" });
  }
  if (!context.tower || !context.floorLabel || !context.flatNumber) return null;
  if (!/^(?:G|GROUND|\d{1,2})$/i.test(context.floorLabel)) return null;
  return resolveUnitInteriorTour({
    tower: context.tower, floor: context.floorLabel, flatNumber: context.flatNumber,
  });
}

export function getWalkthroughContext(
  searchParams: SearchParamsLike,
): WalkthroughContext {
  const tower = searchParams.get("tower");
  const bhkValue = Number(searchParams.get("bhk"));

  return {
    apartmentId: searchParams.get("apartmentId"),
    flatNumber: searchParams.get("flatNumber"),
    tower:
      tower === "Tower A" ||
      tower === "Tower B" ||
      tower === "Tower C" ||
      tower === "Tower D"
        ? tower
        : null,
    floorLabel: searchParams.get("floorLabel"),
    bhk: Number.isFinite(bhkValue) && bhkValue > 0 ? bhkValue : null,
  };
}
