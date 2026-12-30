"use client";

import { useCallback, useEffect, useState } from "react";
import HeroSection from "@/components/sections/HeroSection";
import AiraRevealPreloader from "@/components/ui/AiraRevealPreloader";
import { canRevealHomeHero, HOME_VIDEO_PRELOAD_WAIT_MS, type HomeVideoLoadStatus } from "@/lib/home-hero-loading";
import type { HomeDeveloperConfig } from "@/types/developer-config";
import { getAiraMasterplanVideoCache } from "@/lib/masterplan-video-cache";
import { scheduleMasterplanWarmup } from "@/lib/masterplan-warmup";

export default function HomePageClient({ config }: { config: HomeDeveloperConfig }) {
  const [introComplete, setIntroComplete] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [videoStatus, setVideoStatus] = useState<HomeVideoLoadStatus>("loading");
  const [videoWaitExpired, setVideoWaitExpired] = useState(false);

  useEffect(() => {
    // This deadline never bypasses the required AVIF preview.
    const timer = window.setTimeout(() => setVideoWaitExpired(true), HOME_VIDEO_PRELOAD_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!introComplete || videoStatus === "loading") return;
    const cache = getAiraMasterplanVideoCache(config.masterPlanWarmupVideoKey);
    if (!cache) return;
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
    }).connection;
    return scheduleMasterplanWarmup(cache, { connection });
  }, [introComplete, videoStatus, config.masterPlanWarmupVideoKey]);

  const handleIntroComplete = useCallback(() => {
    if (previewReady) setIntroComplete(true);
  }, [previewReady]);
  const handlePreviewError = useCallback(() => setPreviewError(true), []);

  return (
    <>
      {!introComplete ? (
        <AiraRevealPreloader
          readyToComplete={canRevealHomeHero(previewReady, videoStatus, videoWaitExpired)}
          onComplete={handleIntroComplete}
          errorMessage={previewError ? "The home preview could not load. Please retry." : undefined}
        />
      ) : null}
      <main
        aria-hidden={!introComplete}
        className={`app-screen overflow-hidden bg-neutral-950 text-white ${introComplete ? "" : "pointer-events-none"}`}
      >
        <HeroSection
          heroImageSrc={config.heroPosterKey}
          heroVideoSrc={config.heroVideoKey}
          active={introComplete}
          onHeroReadyChange={setPreviewReady}
          onVideoStatusChange={setVideoStatus}
          onPreviewError={handlePreviewError}
        />
      </main>
    </>
  );
}
