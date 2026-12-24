"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getWalkthroughHandoff, getServerWalkthroughHandoff, subscribeWalkthroughHandoff } from "@/lib/exterior-tour/walkthrough-handoff";
import styles from "./AiraExteriorPreloader.module.css";

export default function AiraExteriorPreloader({ progress = 0, onRevealComplete, walkthroughName = "exterior walkthrough" }: {
  progress?: number;
  onRevealComplete?: () => void;
  walkthroughName?: string;
}) {
  const reducedMotion = useReducedMotion();
  const handoff = useSyncExternalStore(subscribeWalkthroughHandoff, getWalkthroughHandoff, getServerWalkthroughHandoff);
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCompleteRef = useRef(onRevealComplete);
  const finishedRef = useRef(false);
  const [finished, setFinished] = useState(false);
  useEffect(() => { onCompleteRef.current = onRevealComplete; }, [onRevealComplete]);
  const finishReveal = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFinished(true);
    onCompleteRef.current?.();
  }, []);
  useEffect(() => {
    // Match the homepage's media watchdog: blocked playback must not trap visitors.
    const timer = window.setTimeout(finishReveal, 3300);
    return () => window.clearTimeout(timer);
  }, [finishReveal]);
  useEffect(() => {
    if (reducedMotion) {
      videoRef.current?.pause();
      const timer = window.setTimeout(finishReveal, 0);
      return () => window.clearTimeout(timer);
    }
  }, [reducedMotion, finishReveal]);
  const value = Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress))) : 0;

  if (handoff) return null;

  return (
    <motion.div
      data-aira-exterior-preloader
      className={styles.screen}
      role="status"
      aria-label={`Loading ${walkthroughName}: ${value}%`}
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className={styles.flowers} aria-hidden="true">
        <span className={styles.topRight} />
        <span className={styles.bottomLeft} />
      </div>
      <div className={styles.center}>
        <div className={styles.logo} data-reveal-finished={finished}>
          <video
            ref={videoRef}
            src="/aira-logo-reveal-premium-v5.mp4"
            width={480}
            height={220}
            autoPlay
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            controls={false}
            aria-label="AIRA by Ranav logo reveal"
            onEnded={finishReveal}
            onError={finishReveal}
          />
          {/* Homepage final frame is only a hold/fallback after playback, not the entrance. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/aira-logo-reveal-final-v5.webp" alt="" aria-hidden="true"
            width={480} height={220} draggable={false} />
        </div>
      </div>
    </motion.div>
  );
}
