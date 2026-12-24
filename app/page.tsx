import HomePageClient from "@/components/HomePageClient";
import { buildPageMetadata, DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/metadata";
import { AIRA_HOME_VIDEO, AIRA_HOME_PREVIEW } from "@/lib/aira-home-media";
import { AIRA_MASTERPLAN_VIDEO_PATH } from "@/lib/aira-masterplan-media";
import type { HomeDeveloperConfig } from "@/types/developer-config";

export const metadata = buildPageMetadata({
  title: SITE_NAME,
  description: DEFAULT_DESCRIPTION,
  keywords: [
    "AIRA by Ranav",
    "AIRA Whitefield",
    "luxury apartments",
    "master plan",
    "project overview",
    "real estate walkthrough",
  ],
});

export default function HomePage() {
  const home: HomeDeveloperConfig = {
    entryVideoKey: "",
    heroVideoKey: AIRA_HOME_VIDEO,
    heroLoopVideoKey: AIRA_HOME_VIDEO,
    heroMobileFallbackKey: AIRA_HOME_PREVIEW,
    heroStageFallbackKey: AIRA_HOME_PREVIEW,
    heroPosterKey: AIRA_HOME_PREVIEW,
    heroLogoKey: "",
    masterPlanWarmupVideoKey: AIRA_MASTERPLAN_VIDEO_PATH,
  };

  return (
    <>
      <link
        rel="preload"
        as="image"
        href={AIRA_HOME_PREVIEW}
        type="image/avif"
        fetchPriority="high"
      />
      <HomePageClient
        config={home}
      />
    </>
  );
}
