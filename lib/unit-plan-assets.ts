import manifest from "@/data/unit-plan-assets.json";

// Only the uploaded corrected collection is selected by the current manifest.
// The explicit CDN base wins over stale environment settings; public copies
// are regeneration artifacts, never a runtime fallback.
const manifestBaseUrl = (manifest as { assetBaseUrl?: string }).assetBaseUrl?.trim();
const assetBaseUrl = (manifestBaseUrl || process.env.NEXT_PUBLIC_UNIT_PLAN_ASSET_BASE_URL?.trim() || "https://cdn.sthyra.com/TULA/Images/unit-plans").replace(/\/+$/, "");
// Keep readable filenames on disk. URL-encode spaces, '+' and '&' only for requests.
const assetUrl = (key: string) => `${assetBaseUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
const assetsByVariant = new Map<string, (typeof manifest.assets)[number]>();
for (const asset of manifest.assets) {
  for (const flat of asset.flats) {
    const key = `${asset.tower}:${flat}:${asset.floorRange}`;
    if (assetsByVariant.has(key)) throw new Error(`Duplicate unit plan variant: ${key}`);
    assetsByVariant.set(key, asset);
  }
}

// Reuse the supplied image only where the original CAD confirms the same
// complete layout and orientation. Keep one AVIF/R2 key per source image.
type SharedVariant = { tower: string; flat: string; floorRange: string; uses: { tower: string; flat: string; floorRange: string } };
for (const variant of manifest.sharedVariants as SharedVariant[]) {
  const targetKey = `${variant.tower}:${variant.flat}:${variant.floorRange}` as const;
  const sourceKey = `${variant.uses.tower}:${variant.uses.flat}:${variant.uses.floorRange}` as const;
  const asset = assetsByVariant.get(sourceKey);
  if (!asset || assetsByVariant.has(targetKey)) throw new Error(`Invalid shared unit plan: ${targetKey} -> ${sourceKey}`);
  assetsByVariant.set(targetKey, asset);
}

export function resolveLatestUnitPlan(tower: string, flat: string, floorRange: string) {
  const asset = assetsByVariant.get(`${tower}:${flat}:${floorRange}`);
  if (!asset) return null;

  return {
    image: assetUrl(asset.key),
    r2Key: asset.r2Key,
    sourcePath: asset.source,
  };
}
