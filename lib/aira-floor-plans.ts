import sources from "@/data/aira-floor-plan-sources.json";

const plansByVariant = new Map(sources.plans.map(plan => [plan.variantId, {
  id: `aira-plan-${plan.slug}`,
  // Use the lightweight approved preview in every site view, including zoom.
  image: `/unit-plans/aira/v1/preview/${plan.slug}.avif`,
  previewImage: `/unit-plans/aira/v1/preview/${plan.slug}.avif`,
  sourcePath: `Aira - 8K PNG/${plan.source}`,
}]));

/** Explicit supplied-image mapping, kept separate from the original workbook. */
export function getAiraFloorPlan(variantId: string) {
  return plansByVariant.get(variantId) ?? null;
}
