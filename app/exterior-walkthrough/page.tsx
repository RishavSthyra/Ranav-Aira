import ExteriorPanoWalkthrough from "@/components/tour/ExteriorPanoWalkthrough";
import {
  airaExteriorNodes,
  airaExteriorScenes,
  AIRA_EXTERIOR_INITIAL_NODE_ID,
  AIRA_EXTERIOR_INITIAL_PREVIEW,
  AIRA_EXTERIOR_PANO_BASE_PATH,
} from "@/data/airaExteriorTour";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "Exterior Walkthrough",
  description: "Explore the AIRA garden villa landscape in a panoramic exterior walkthrough.",
  keywords: ["AIRA exterior walkthrough", "panorama tour", "garden villas"],
});

export default function ExteriorTourPage() {
  return (
    <main className="relative h-[100svh] min-h-[100svh] w-full overflow-hidden bg-[#040608]">
      <link rel="preload" as="image" href={AIRA_EXTERIOR_INITIAL_PREVIEW} crossOrigin="anonymous" fetchPriority="high" />
      <div className="absolute inset-0">
        <ExteriorPanoWalkthrough
          nodes={airaExteriorNodes}
          cdnBaseUrl={AIRA_EXTERIOR_PANO_BASE_PATH}
          initialNodeId={AIRA_EXTERIOR_INITIAL_NODE_ID}
          amenities={airaExteriorScenes}
          showMinimap
          className="h-full w-full rounded-none"
          title="AIRA Exterior Walkthrough"
          subtitle="Explore the garden villa landscape."
        />
      </div>
    </main>
  );
}
