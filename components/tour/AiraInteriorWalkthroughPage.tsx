import { Suspense } from "react";
import { notFound } from "next/navigation";
import InteriorPanoWalkthrough from "./InteriorPanoWalkthrough";
import { loadAiraInteriorTour } from "@/lib/server/aira-interior-panos";

export default function AiraInteriorWalkthroughPage({ unitNumber, balconyCamera }: { unitNumber: string; balconyCamera?: string }) {
  const tour = loadAiraInteriorTour(unitNumber);
  if (!tour) notFound();
  const selected = balconyCamera ? tour.balconyEntries.find(entry => entry.camera === balconyCamera) : undefined;
  if (balconyCamera && !selected) notFound();
  const firstBalcony = selected ?? (tour.interiorPending ? tour.balconyEntries[0] : undefined);
  const first = firstBalcony ?? tour.config.furnishedNodes[0];
  const preview = `${firstBalcony ? tour.config.balconyPanoBasePath : tour.config.furnishedPanoBasePath}/${encodeURIComponent(first.panoId!)}/preview.jpg`;
  return (
    <main className="relative h-dvh w-full bg-[#111912]" data-aira-interior-unit={unitNumber}>
      <h1 className="sr-only">Residence {unitNumber} interior walkthrough</h1>
      <p className="sr-only">Representative interior views with a clickable AIRA floor-plan minimap.</p>
      <link rel="preconnect" href="https://cdn.sthyra.com" crossOrigin="anonymous" />
      <link rel="preload" as="image" href={preview} crossOrigin="anonymous" fetchPriority="high" />
      <Suspense fallback={<div className="h-full w-full bg-[#111912]" />}>
        <InteriorPanoWalkthrough key={`aira-${unitNumber}`} config={tour.config}
          verifiedNodeIds={[...tour.config.furnishedNodes, ...(tour.config.balconyNodes ?? [])].map(node => node.id)}
          initialNodeId={selected?.id}
          className="h-full w-full rounded-none border-0" forceFurnished
          minimap={tour.minimap} furnishedMinimap={tour.minimap}
          representativeFurnished showMinimap showPointNavigation={false}
          showDeveloperInfo={false} showModeToggle={false} showDimensionsToggle={false}
          dimensionMarkers={{}} preserveNodeOnModeToggle={false}
          doorwayNavigation={tour.doorwayNavigation}
          blockedNavigationPairs={tour.blockedNavigationPairs} additionalNavigationPairs={tour.additionalNavigationPairs} navigationYawOverrides={[]}
          nodeLabels={tour.labels} backToMasterplanHref="/master-plan" />
      </Suspense>
    </main>
  );
}
