"use client";

import { useEffect, useRef } from "react";
import {
  Building2, Footprints, Heart, House, LandPlot, MapPin,
  type MotionIconHandle,
} from "lucide-motion";
import type { Variants } from "motion/react";
import type { SiteNavHref } from "@/lib/site-navigation";

const icons = {
  "/": House,
  "/project-overview": Building2,
  "/area-map": MapPin,
  "/amenities": Heart,
  "/master-plan": LandPlot,
  "/exterior-walkthrough": Footprints,
};

const pinBounce: Variants = {
  rest: { y: 0 },
  active: { y: [0, -2, 0], transition: { duration: 0.5, ease: "easeInOut", repeat: 0 } },
};
// Lucide's left foot is paths 0/3; right foot is paths 1/2 (including heels).
const footsteps = (index: number): Variants => ({
  rest: { y: 0, opacity: 1 },
  active: {
    y: [0, -1.8, 0], opacity: [1, 0.65, 1],
    transition: { duration: 0.35, delay: index === 0 || index === 3 ? 0 : 0.18, ease: "easeInOut", repeat: 0 },
  },
});

export default function AnimatedNavIcon({ href, className, strokeWidth = 1.8, homeAsHouse = false }: {
  href: SiteNavHref;
  className?: string;
  strokeWidth?: number;
  homeAsHouse?: boolean;
}) {
  const handle = useRef<MotionIconHandle>(null);
  const Icon = href === "/" && homeAsHouse ? House : icons[href];

  useEffect(() => {
    // Listen on the real link so its complete hit area and keyboard focus work.
    const link = handle.current?.node?.closest("a");
    if (!link) return;
    let lastPlay = -Infinity;
    const play = () => {
      const now = performance.now();
      if (now - lastPlay < 150) return;
      lastPlay = now;
      handle.current?.play(); // The library guards the system reduced-motion setting.
    };
    const touch = (event: PointerEvent) => { if (event.pointerType === "touch") play(); };
    link.addEventListener("mouseenter", play);
    link.addEventListener("focus", play);
    link.addEventListener("pointerdown", touch);
    return () => {
      link.removeEventListener("mouseenter", play);
      link.removeEventListener("focus", play);
      link.removeEventListener("pointerdown", touch);
    };
  }, [href, homeAsHouse]);

  return <Icon
    ref={handle}
    className={className}
    strokeWidth={strokeWidth}
    fill="none"
    trigger="manual"
    mode={href === "/amenities" ? "signature" : "draw"}
    variants={href === "/area-map" ? pinBounce : href === "/exterior-walkthrough" ? footsteps : undefined}
    duration={0.5}
    stagger={0.025}
    repeat={0}
    reducedMotion="system"
    data-animated-nav-icon={href}
    aria-hidden="true"
    focusable="false"
  />;
}
