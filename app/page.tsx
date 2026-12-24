import HomePageClient from "@/components/HomePageClient";
import { getPublishedDeveloperRuntimeConfig } from "@/lib/developer-config";
import { buildPageMetadata, DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/metadata";
import { MASTER_PLAN_ORBIT_VIDEO_URL } from "@/lib/master-plan-asset-keys";
import { signR2AssetKeys } from "@/lib/server/r2-signed-assets";
import { TOWER_SELECTION_IMAGE_URL } from "@/lib/tower-selection-assets";

const HOME_IMAGE_URL = "/hom1.avif";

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

export default async function HomePage() {
  const runtimeConfig = await getPublishedDeveloperRuntimeConfig();
  const home = {
    ...runtimeConfig.home,
    entryVideoKey: "",
    heroVideoKey: "",
    heroLoopVideoKey: "",
    heroMobileFallbackKey: HOME_IMAGE_URL,
    heroStageFallbackKey: HOME_IMAGE_URL,
    heroPosterKey: HOME_IMAGE_URL,
    masterPlanWarmupVideoKey: MASTER_PLAN_ORBIT_VIDEO_URL,
  };
  const signedHomeCriticalAssets = signR2AssetKeys([home.masterPlanWarmupVideoKey]);

  return (
    <>
      <link
        rel="preload"
        as="image"
        href={TOWER_SELECTION_IMAGE_URL}
        fetchPriority="high"
      />
      <HomePageClient
        config={home}
        initialSignedAssetUrls={signedHomeCriticalAssets}
      />
    </>
  );
}
