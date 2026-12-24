import { Suspense } from "react";
import { withUnitBalconies } from "@/lib/unit-balcony-panos";
import { ORIGINAL_FURNISHED_ENTRANCE_NODE_ID } from "@/lib/furnished-interior-panos";
import { notFound } from "next/navigation";
import InteriorPanoWalkthrough from "@/components/tour/InteriorPanoWalkthrough";
import AiraInteriorWalkthroughPage from "./AiraInteriorWalkthroughPage";
import { getWalkthroughTour } from "@/lib/walkthrough";
import { loadUnitInteriorPanos } from "@/lib/server/unit-interior-panos";
import { getAssetWorkerDomain } from "@/lib/server/r2-signed-assets";
import { getPublishedDeveloperRuntimeConfig } from "@/lib/developer-config";
import { withFurnishedInterior, withOriginalFurnishedInterior, getFurnishedMinimap, getFurnishedNavigation } from "@/lib/furnished-interior-panos";
import { KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS, KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS, KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES } from "./interior-pano-config";

export type WalkthroughPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function UnitInteriorWalkthroughPage({ searchParams }: WalkthroughPageProps) {
  const values = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") params.set(key, value);
    else if (value) notFound();
  }
  if (params.has("project") && params.get("project") !== "aira") notFound();
  if (params.get("project") === "aira" || params.get("apartmentId")?.startsWith("aira-")) {
    const unitNumber = params.get("unit") ?? params.get("flatNumber") ?? params.get("apartmentId")?.slice(5) ?? "";
    if (params.get("apartmentId") && params.get("apartmentId") !== `aira-${unitNumber}`) notFound();
    return <AiraInteriorWalkthroughPage unitNumber={unitNumber} balconyCamera={params.get("balcony") ?? undefined} />;
  }
  const tour = getWalkthroughTour(params);
  if (!tour) notFound();
  const workerDomain = getAssetWorkerDomain();
  const useOriginalFurnished = tour.furnishedTour === "3bhk";
  const newFurnishedTour = tour.furnishedTour === "3bhk" ? null : tour.furnishedTour;
  const existingConfig = useOriginalFurnished ? {
    ...(await getPublishedDeveloperRuntimeConfig()).interior,
    furnishedInitialNodeId: ORIGINAL_FURNISHED_ENTRANCE_NODE_ID,
  } : null;
  const bare = tour.kind === "unit-bare-shell" ? await loadUnitInteriorPanos(tour.plan.planId) : null;
  const baseUnitPanos = bare ? (useOriginalFurnished
    ? withOriginalFurnishedInterior(bare, existingConfig!)
    : withFurnishedInterior(bare, newFurnishedTour)) : null;
  const furnishedMinimap = newFurnishedTour ? getFurnishedMinimap(newFurnishedTour) : undefined;
  const unitPanos = baseUnitPanos && tour.plan ? withUnitBalconies(
    baseUnitPanos, tour.apartment.unitLabel, tour.plan.planId, tour.furnishedTour, furnishedMinimap,
  ) : null;

  return (
    <main className="relative h-dvh w-full bg-[#0a0a0a]">
      <link rel="preconnect" href={workerDomain} crossOrigin="anonymous" />
      <link rel="dns-prefetch" href={workerDomain} />
      <div className={`pointer-events-none absolute left-3 top-3 z-40 text-white sm:left-5 sm:top-5 ${unitPanos ? "max-w-[calc(56%-1.5rem)] sm:max-w-[calc(100%-17rem)]" : "max-w-[calc(100%-14rem)]"}`}>
        <div className="w-fit rounded-xl bg-black/45 px-3 py-2 text-sm backdrop-blur-xl">
          {tour.apartment.unitLabel} · {tour.apartment.bhkLabel}
          {unitPanos && !tour.furnishedTour ? " · Bare shell" : ""}
        </div>
      </div>
      <Suspense fallback={<div className="h-full w-full bg-[#0a0a0a]" />}>
        {unitPanos ? (
          <InteriorPanoWalkthrough
            key={tour.apartment.unitKey}
            config={unitPanos.config}
            className="h-full w-full rounded-none border-0"
            forceBareShell={!tour.furnishedTour}
            minimap={unitPanos.minimap}
            furnishedMinimap={useOriginalFurnished ? null : unitPanos.furnishedMinimap}
            representativeFurnished={Boolean(tour.furnishedTour) && !useOriginalFurnished}
            preserveNodeOnModeToggle={!tour.furnishedTour}
            showMinimap
            backToMasterplanHref="/master-plan"
            showModeToggle={Boolean(tour.furnishedTour)}
            showDimensionsToggle={useOriginalFurnished}
            dimensionMarkers={useOriginalFurnished ? undefined : {}}
            nodeLabels={unitPanos.labels}
            blockedNavigationPairs={useOriginalFurnished ? [...unitPanos.blockedNavigationPairs, ...KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS] : unitPanos.blockedNavigationPairs}
            additionalNavigationPairs={useOriginalFurnished ? [...unitPanos.additionalNavigationPairs, ...KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS] : unitPanos.additionalNavigationPairs}
            navigationYawOverrides={[...(useOriginalFurnished ? KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES : newFurnishedTour ? getFurnishedNavigation(newFurnishedTour).yawOverrides : []), ...unitPanos.balconyYawOverrides]}
          />
        ) : (
          <InteriorPanoWalkthrough key={tour.apartment.unitKey} config={existingConfig!}
            className="h-full w-full rounded-none border-0" backToMasterplanHref="/master-plan"
            preserveNodeOnModeToggle={false} showDimensionsToggle={useOriginalFurnished} />
        )}
      </Suspense>
    </main>
  );
}
