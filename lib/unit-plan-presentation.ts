import { resolveLatestUnitPlan } from "./unit-plan-assets";

const incorrectCOddFilename = "Tower C - Flat 01 - 3BHK 3T Type 4 - Third + Odd Floors - North - Special";

type PlanPresentationInput = { floorPlanImage: string; floorPlanPreviewImage?: string; floorPlanSourcePath: string };

/** Residence artwork only: never alter a walkthrough's registered image space.
 * C-01 upper odd floors and A-05 upper odd floors share the audited upper3 /
 * upperOdd layout. The supplied C PNG incorrectly depicts the study layout.
 * Use the existing Cloudflare A artwork, with a code-native flat-label overlay.
 * This preserves every architectural pixel and leaves the source files intact.
 */
export function getUnitPlanPresentation(plan: PlanPresentationInput, fullResolution = false) {
  let imagePath = plan.floorPlanImage;
  try { imagePath = decodeURIComponent(imagePath.split("?")[0]); } catch { /* Retain invalid input for the normal image error handling. */ }
  const isIncorrectCOddPlan = plan.floorPlanSourcePath.endsWith(`/${incorrectCOddFilename}.png`)
    || imagePath.endsWith(`/${incorrectCOddFilename}.avif`);
  // Also honour preview-only delivery for AIRA records loaded before the URL switch.
  const usePreview = !fullResolution || imagePath.startsWith("/unit-plans/aira/");

  if (!isIncorrectCOddPlan) return {
    image: usePreview && plan.floorPlanPreviewImage ? plan.floorPlanPreviewImage : plan.floorPlanImage,
    label: null,
  };

  const replacement = resolveLatestUnitPlan("A", "05", "Third+Odd");
  if (!replacement) throw new Error("Missing approved C-01 replacement artwork: A-05 Third+Odd");
  return {
    image: replacement.image,
    label: {
      text: "FLAT-01",
      viewBox: "0 0 2048 1271",
      x: 1045, y: 3, width: 89, height: 28,
      textX: 1089.5, textY: 24,
    },
  };
}
