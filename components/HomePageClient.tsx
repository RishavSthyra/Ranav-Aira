"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import HeroSection from "@/components/sections/HeroSection";
import AiraRevealPreloader from "@/components/ui/AiraRevealPreloader";
import { scheduleAmenityVideoWarmup } from "@/lib/amenity-video-warmup";
import { preloadBrochureImageSet } from "@/lib/brochure-image-preload";
import {
  getMasterPlanFrameCdnUrl,
  getMasterPlanFramePreloadSequence,
} from "@/data/masterPlanFrameCdnUrls";
import { primeSignedAssetUrls } from "@/src/lib/signed-assets";
import { useSignedAssetUrls } from "@/src/lib/use-signed-assets";
import type { HomeDeveloperConfig } from "@/types/developer-config";
import {
  BROCHURE_PAGES,
  PROJECT_OVERVIEW_BACKGROUND_SRC,
} from "@/lib/brochure-pages";

const HOME_PRELOADER_MAX_WAIT_MS = 3_150;
const PROJECT_OVERVIEW_CRITICAL_IMAGES = [
  PROJECT_OVERVIEW_BACKGROUND_SRC,
  ...BROCHURE_PAGES.slice(0, 3).map((page) => page.src),
];

export default function HomePageClient({
  config,
  initialSignedAssetUrls = {},
}: {
  config: HomeDeveloperConfig;
  initialSignedAssetUrls?: Record<string, string>;
}) {
  const { heroPosterKey: heroImageSrc, masterPlanWarmupVideoKey } = config;
  primeSignedAssetUrls(initialSignedAssetUrls);
  const loaderStartedAtRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [introComplete, setIntroComplete] = useState(false);
  const [heroReady, setHeroReady] = useState(false);
  const [projectOverviewAssetsReady, setProjectOverviewAssetsReady] =
    useState(false);
  const signedAssetUrls = useSignedAssetUrls([masterPlanWarmupVideoKey]);
  const signedMasterPlanScrubVideoUrl =
    signedAssetUrls[masterPlanWarmupVideoKey] ??
    initialSignedAssetUrls[masterPlanWarmupVideoKey] ??
    null;

  useEffect(() => {
    loaderStartedAtRef.current = window.performance.now();
    const maximumWaitTimer = window.setTimeout(() => {
      setLoading(false);
    }, HOME_PRELOADER_MAX_WAIT_MS);
    return () => window.clearTimeout(maximumWaitTimer);
  }, []);

  useEffect(() => {
    if (!heroReady || !projectOverviewAssetsReady) return;
    const elapsed = window.performance.now() - loaderStartedAtRef.current;
    const remainingVisibleMs = Math.max(0, 1450 - elapsed);
    const timer = window.setTimeout(() => {
      setLoading(false);
    }, remainingVisibleMs + 260);
    return () => window.clearTimeout(timer);
  }, [heroReady, projectOverviewAssetsReady]);

  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    void preloadBrochureImageSet(PROJECT_OVERVIEW_CRITICAL_IMAGES, {
      priorityUrls: PROJECT_OVERVIEW_CRITICAL_IMAGES,
      concurrency: 4,
    }).then(() => {
      if (!cancelled) setProjectOverviewAssetsReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loading]);

  useEffect(() => {
    if (!heroReady) return;
    const timer = window.setTimeout(() => {
      scheduleAmenityVideoWarmup({ profile: "home" });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [heroReady]);

  const handleIntroComplete = useCallback(() => {
    setLoading(false);
    setIntroComplete(true);
  }, []);

  useEffect(() => {
    if (!loading) return;

    const abortController = new AbortController();
    let warmVideo: HTMLVideoElement | null = null;
    let idleId: number | undefined;
    let timeoutId: number | undefined;

    if (signedMasterPlanScrubVideoUrl) {
      warmVideo = document.createElement("video");
      warmVideo.preload = "auto";
      warmVideo.muted = true;
      warmVideo.playsInline = true;
      warmVideo.src = signedMasterPlanScrubVideoUrl;
      warmVideo.load();
    }

    const warmMasterPlanAssets = () => {
      getMasterPlanFramePreloadSequence(1, 10).forEach((frame) => {
        const image = new window.Image();
        image.decoding = "async";
        image.src = getMasterPlanFrameCdnUrl(frame);
      });
      for (const model of ["/models/forglb.glb", "/models/forglb%20-%20Copy.glb"]) {
        void fetch(model, {
          cache: "force-cache",
          signal: abortController.signal,
        }).catch(() => undefined);
      }
    };

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(warmMasterPlanAssets, { timeout: 900 });
    } else {
      timeoutId = window.setTimeout(warmMasterPlanAssets, 300);
    }

    return () => {
      abortController.abort();
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (warmVideo) {
        warmVideo.pause();
        warmVideo.removeAttribute("src");
        warmVideo.load();
      }
    };
  }, [loading, signedMasterPlanScrubVideoUrl]);

  return (
    <>
      {!introComplete ? (
        <AiraRevealPreloader
          readyToComplete={!loading}
          onComplete={handleIntroComplete}
        />
      ) : null}
      <main
        aria-hidden={!introComplete}
        className={`app-screen overflow-hidden bg-neutral-950 text-white ${
          introComplete ? "" : "pointer-events-none"
        }`}
      >
        <HeroSection
          heroImageSrc={heroImageSrc}
          onHeroReadyChange={setHeroReady}
        />
      </main>
    </>
  );
}
