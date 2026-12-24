"use client";

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import { AIRA_HOME_PREVIEW_FALLBACK } from "@/lib/aira-home-media";
import { hasHomeVideoBuffer, type HomeVideoLoadStatus } from "@/lib/home-hero-loading";
import HomeHeroCopy from "./HomeHeroCopy";

type HeroSectionProps = {
  heroImageSrc: string;
  heroVideoSrc: string;
  active: boolean;
  onHeroReadyChange?: (ready: boolean) => void;
  onVideoStatusChange?: (status: HomeVideoLoadStatus) => void;
  onPreviewError?: () => void;
};

export default function HeroSection({
  heroImageSrc, heroVideoSrc, active, onHeroReadyChange, onVideoStatusChange, onPreviewError,
}: HeroSectionProps) {
  const router = useRouter();
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const scrollLockRef = useRef(false);
  const frameRef = useRef(0);
  const presentationRef = useRef(0);
  const [previewSource, setPreviewSource] = useState(heroImageSrc);
  const [previewReady, setPreviewReady] = useState(false);
  const [videoVisible, setVideoVisible] = useState(false);

  const markPreviewReady = useCallback(async (image: HTMLImageElement) => {
    try { await image.decode(); } catch { /* A successfully loaded image can still be displayed. */ }
    if (!image.complete || image.naturalWidth === 0) return;
    setPreviewReady(true);
    onHeroReadyChange?.(true);
  }, [onHeroReadyChange]);
  const handlePreviewLoad = useCallback((event: SyntheticEvent<HTMLImageElement>) => {
    void markPreviewReady(event.currentTarget);
  }, [markPreviewReady]);
  useEffect(() => {
    // Cached images can finish before hydration attaches the load handler.
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth > 0) void markPreviewReady(image);
  }, [markPreviewReady, previewSource]);
  const handlePreviewError = useCallback(() => {
    if (previewSource !== AIRA_HOME_PREVIEW_FALLBACK) setPreviewSource(AIRA_HOME_PREVIEW_FALLBACK);
    else onPreviewError?.();
  }, [onPreviewError, previewSource]);
  const checkVideoBuffer = useCallback(() => {
    if (videoRef.current && hasHomeVideoBuffer(videoRef.current)) onVideoStatusChange?.("ready");
  }, [onVideoStatusChange]);
  const handleVideoError = useCallback(() => {
    const video = videoRef.current;
    if (video && presentationRef.current) video.cancelVideoFrameCallback?.(presentationRef.current);
    cancelAnimationFrame(frameRef.current);
    setVideoVisible(false);
    onVideoStatusChange?.("unavailable");
  }, [onVideoStatusChange]);
  const handlePlaying = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (presentationRef.current) video.cancelVideoFrameCallback?.(presentationRef.current);
    cancelAnimationFrame(frameRef.current);
    checkVideoBuffer();
    const present = () => {
      if (!video.paused && video.readyState >= 2) setVideoVisible(true);
    };
    // Fade only after a decoded video frame has actually been presented.
    if (video.requestVideoFrameCallback) presentationRef.current = video.requestVideoFrameCallback(present);
    else frameRef.current = requestAnimationFrame(() => { frameRef.current = requestAnimationFrame(present); });
  }, [checkVideoBuffer]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPlayback = () => {
      video.muted = true;
      video.defaultMuted = true;
      checkVideoBuffer();
      if (reducedMotion.matches) onVideoStatusChange?.("unavailable");
      if (!active || !previewReady || reducedMotion.matches || document.visibilityState === "hidden") video.pause();
      else void video.play().catch(error => {
        if (error?.name !== "AbortError") handleVideoError();
      });
    };
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    reducedMotion.addEventListener("change", syncPlayback);
    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
      reducedMotion.removeEventListener("change", syncPlayback);
      video.pause();
      cancelAnimationFrame(frameRef.current);
      if (presentationRef.current) video.cancelVideoFrameCallback?.(presentationRef.current);
    };
  }, [active, checkVideoBuffer, handleVideoError, onVideoStatusChange, previewReady]);

  useEffect(() => {
    if (!active) return;
    // Route code only, after the hero has priority. No speculative GLBs or other films.
    const timer = window.setTimeout(() => router.prefetch("/project-overview"), 2000);
    return () => window.clearTimeout(timer);
  }, [active, router]);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY <= 20 || scrollLockRef.current || !active) return;
      event.preventDefault();
      scrollLockRef.current = true;
      router.push("/project-overview");
    };
    section.addEventListener("wheel", handleWheel, { passive: false });
    return () => section.removeEventListener("wheel", handleWheel);
  }, [active, router]);

  return (
    <section ref={sectionRef} data-home-hero data-video-visible={videoVisible}
      className="relative app-screen w-full overflow-hidden bg-black text-white">
      {/* The eager AVIF stays mounted underneath playback and survives video errors. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imageRef} data-home-hero-preview src={previewSource}
        alt="AIRA curved balconies with cascading greenery" width={3840} height={2160}
        loading="eager" decoding="async" fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover object-center"
        onLoad={handlePreviewLoad} onError={handlePreviewError} />
      <video ref={videoRef} data-home-hero-video src={heroVideoSrc}
        poster={heroImageSrc} width={3840} height={2160}
        muted loop playsInline preload="auto" autoPlay={active}
        disablePictureInPicture disableRemotePlayback controls={false} aria-hidden="true"
        className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500 motion-reduce:transition-none ${videoVisible && previewReady ? "opacity-100" : "opacity-0"}`}
        onLoadedData={checkVideoBuffer} onCanPlay={checkVideoBuffer} onCanPlayThrough={checkVideoBuffer}
        onProgress={checkVideoBuffer} onPlaying={handlePlaying} onError={handleVideoError} />
      <HomeHeroCopy active={active} />
    </section>
  );
}
