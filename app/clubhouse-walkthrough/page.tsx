import ExteriorPanoWalkthrough from "@/components/tour/ExteriorPanoWalkthrough";
import { airaClubhouseNodes, airaClubhouseScenes, AIRA_CLUBHOUSE_INITIAL_NODE_ID,
  AIRA_CLUBHOUSE_INITIAL_PREVIEW, AIRA_CLUBHOUSE_PANO_BASE_PATH } from "@/data/airaClubhouseTour";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({ title: "Clubhouse Walkthrough",
  description: "Explore the AIRA clubhouse ground floor in an interactive panoramic walkthrough." });

export default function ClubhouseWalkthroughPage() {
  return (
    <main className="relative h-[100svh] min-h-[100svh] w-full overflow-hidden bg-[#040608]">
      <link rel="preconnect" href="https://cdn.sthyra.com" crossOrigin="anonymous" />
      <link rel="preload" as="image" href={AIRA_CLUBHOUSE_INITIAL_PREVIEW} crossOrigin="anonymous" fetchPriority="high" />
      <div className="absolute inset-0">
        <ExteriorPanoWalkthrough nodes={airaClubhouseNodes} cdnBaseUrl={AIRA_CLUBHOUSE_PANO_BASE_PATH}
          initialNodeId={AIRA_CLUBHOUSE_INITIAL_NODE_ID} amenities={airaClubhouseScenes}
          showMinimap={false} className="h-full w-full rounded-none" tourVariant="clubhouse"
          title="AIRA Clubhouse Walkthrough" subtitle="Explore the clubhouse ground floor." />
      </div>
    </main>
  );
}
