"use client";

import { motion, useReducedMotion } from "framer-motion";
import { memo, useCallback, useEffect, useRef, useState } from "react";

type AiraRevealPreloaderProps = {
  onComplete?: (reason: "played" | "already-seen") => void;
  readyToComplete?: boolean;
  errorMessage?: string;
};

type RevealPhase = "playing" | "holding" | "fading" | "opening";

const SESSION_KEY = "aira-home-reveal-complete-v6";
const LOGO_REVEAL_VIDEO_URL = "/aira-logo-reveal-premium-v5.mp4";
const LOGO_REVEAL_FINAL_FRAME_URL = "/aira-logo-reveal-final-v5.webp";
const CREAM_PANEL_STYLE = {
  backgroundImage:
    "linear-gradient(180deg,#f8f1e8 0%,#f4eadd 38%,#f4eadd 68%,#eee3d6 100%)",
  backgroundSize: "100vw 100vh",
};

export default memo(function AiraRevealPreloader({
  onComplete,
  readyToComplete = true,
  errorMessage,
}: AiraRevealPreloaderProps) {
  const reduceMotion = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  const completionStartedRef = useRef(false);
  const [phase, setPhase] = useState<RevealPhase>("playing");
  const [videoFinished, setVideoFinished] = useState(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!readyToComplete) return;
    try {
      if (window.sessionStorage.getItem(SESSION_KEY) === "1") {
        completionStartedRef.current = true;
        onCompleteRef.current?.("already-seen");
      }
    } catch {
      // Session storage may be unavailable in restrictive browser modes.
    }
  }, [readyToComplete]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const finishReveal = useCallback(() => {
    if (completionStartedRef.current) {
      return;
    }

    completionStartedRef.current = true;
    try {
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Session storage may be unavailable in restrictive browser modes.
    }
    onCompleteRef.current?.("played");
  }, []);

  const markVideoFinished = useCallback(() => {
    setVideoFinished(true);
    setPhase((currentPhase) =>
      currentPhase === "playing" ? "holding" : currentPhase,
    );
  }, []);

  useEffect(() => {
    const playbackWatchdog = window.setTimeout(markVideoFinished, 3_300);

    return () => window.clearTimeout(playbackWatchdog);
  }, [markVideoFinished]);

  const handleVideoMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video || !reduceMotion) {
      return;
    }

    video.currentTime = Math.max(0, video.duration - 0.08);
    video.pause();
    markVideoFinished();
  }, [markVideoFinished, reduceMotion]);

  useEffect(() => {
    if (
      completionStartedRef.current ||
      !videoFinished ||
      !readyToComplete ||
      phase === "fading" ||
      phase === "opening"
    ) {
      return;
    }

    const fadeStartTimer = window.setTimeout(() => {
      setPhase("fading");
    }, 0);

    return () => window.clearTimeout(fadeStartTimer);
  }, [phase, readyToComplete, reduceMotion, videoFinished]);

  useEffect(() => {
    if (phase !== "fading") {
      return;
    }

    const openingTimer = window.setTimeout(
      () => setPhase("opening"),
      reduceMotion ? 80 : 240,
    );

    return () => window.clearTimeout(openingTimer);
  }, [phase, reduceMotion]);

  useEffect(() => {
    if (phase !== "opening") {
      return;
    }

    const completionTimer = window.setTimeout(
      finishReveal,
      reduceMotion ? 220 : 800,
    );

    return () => window.clearTimeout(completionTimer);
  }, [finishReveal, phase, reduceMotion]);

  const opening = phase === "opening";
  const fading = phase === "fading" || opening;

  return (
    <div
      data-home-preloader
      className="fixed inset-0 z-[10000] overflow-hidden"
      role="status"
      aria-live="polite"
      aria-label="Preparing the AIRA experience"
    >
      <motion.div
        className="absolute inset-0 overflow-hidden"
        style={{
          ...CREAM_PANEL_STYLE,
          willChange: "transform",
        }}
        initial={false}
        animate={{ y: opening ? "-101%" : "0%" }}
        transition={{
          duration: reduceMotion ? 0.16 : 0.72,
          ease: [0.83, 0, 0.17, 1],
        }}
      />

      <motion.div
        className="pointer-events-none absolute inset-0 flex items-center justify-center px-6"
        initial={false}
        animate={{ opacity: fading ? 0 : 1 }}
        transition={{
          duration: reduceMotion ? 0.08 : 0.22,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        <div className="flex w-[clamp(8.5rem,14vw,11rem)] flex-col items-center">
          <div className="relative aspect-[24/11] w-full overflow-hidden [transform:translateZ(0)]">
            <video
              ref={videoRef}
              className={`absolute inset-0 block h-full w-full select-none object-contain transition-opacity duration-75 ${
                videoFinished ? "opacity-0" : "opacity-100"
              }`}
              src={LOGO_REVEAL_VIDEO_URL}
              width={480}
              height={220}
              autoPlay
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              controls={false}
              aria-label="AIRA by Ranav logo reveal"
              onLoadedMetadata={handleVideoMetadata}
              onEnded={markVideoFinished}
              onError={markVideoFinished}
            />

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={LOGO_REVEAL_FINAL_FRAME_URL}
              alt=""
              aria-hidden="true"
              width={480}
              height={220}
              draggable={false}
              className={`absolute inset-0 block h-full w-full select-none object-contain transition-opacity duration-75 ${
                videoFinished ? "opacity-100" : "opacity-0"
              }`}
            />
          </div>
          {errorMessage ? (
            <div role="alert" className="mt-5 w-72 text-center text-sm text-[#66513c]">
              <p>{errorMessage}</p>
              <button type="button" onClick={() => window.location.reload()}
                className="mt-3 rounded-full border border-[#66513c]/30 px-5 py-2">Retry</button>
            </div>
          ) : null}
        </div>
      </motion.div>
    </div>
  );
});
