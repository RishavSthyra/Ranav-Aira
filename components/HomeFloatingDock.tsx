"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { BookOpen, Phone } from "lucide-react";
import { siteNavItems, isSiteNavItemActive } from "@/lib/site-navigation";
import AnimatedNavIcon from "./AnimatedNavIcon";
import styles from "./HomeFloatingDock.module.css";

const links = siteNavItems;
const overviewUtilities = [
  { label: "Contact Us", href: "tel:+91-8088004411", icon: Phone },
  { label: "Brochure", href: "/project-overview", icon: BookOpen },
];

export default function SiteNavigation({ showOverviewUtilities = false }: { showOverviewUtilities?: boolean }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const activeIndex = siteNavItems.findIndex(item => isSiteNavItemActive(pathname, item));
  const highlightIndex = hoveredIndex ?? focusedIndex ?? activeIndex;

  const focusItem = (index: number) => {
    setHoveredIndex(null);
    setFocusedIndex(index);
  };

  return (
    <div className={styles.shell} data-site-navigation data-overview-utilities={showOverviewUtilities}
      data-has-sidebar={pathname === "/area-map" || pathname.startsWith("/master-plan")}>
      <nav
        id="site-navigation"
        className={styles.dock}
        aria-label="Explore AIRA"
        style={{ "--dock-rows": links.length - 1 + (showOverviewUtilities ? overviewUtilities.length : 0) } as CSSProperties}
        onPointerLeave={() => setHoveredIndex(null)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFocusedIndex(null);
          }
        }}
      >
        <div className={styles.glassSkin} data-nav-glass="main" aria-hidden="true" />
        <div className={`${styles.glassSkin} ${styles.starGlass}`} data-nav-glass="star" aria-hidden="true" />
        <div className={styles.track} id="sidebar-navigation-links" data-nav-links>
        <span
          className={styles.highlight}
          aria-hidden="true"
          hidden={highlightIndex < 0}
          data-home={highlightIndex === 0}
          data-edge={highlightIndex === 0 ? "start" : highlightIndex === links.length - 1 ? "end" : undefined}
          style={{ "--highlight-index": highlightIndex } as CSSProperties}
        />
        {links.map(({ label, href }, index) => (
          <Link
            key={label}
            href={href}
            prefetch={false}
            className={styles.item}
            aria-label={label}
            aria-current={index === activeIndex ? "page" : undefined}
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") setHoveredIndex(index);
            }}
            onFocus={() => focusItem(index)}
          >
            <motion.span className={styles.itemContent}
              whileHover={reduceMotion ? undefined : { scale: 1.08 }}
              whileTap={reduceMotion ? undefined : { scale: 0.96 }}
              transition={{ type: "spring", mass: 0.1, stiffness: 150, damping: 12 }}>
              <AnimatedNavIcon href={href} className={styles.icon} strokeWidth={1.6} />
              <span className={styles.itemLabel}>{label}</span>
            </motion.span>
          </Link>
        ))}
        {showOverviewUtilities && overviewUtilities.map(({ label, href, icon: Icon }, utilityIndex) => {
          const index = links.length + utilityIndex;
          return (
            <Link key={label} href={href} prefetch={false}
              className={`${styles.item} ${styles.utility}`} data-sidebar-utility={utilityIndex === 0 ? "contact" : "brochure"}
              aria-label={label} title={label}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") setHoveredIndex(index);
              }}
              onFocus={() => focusItem(index)}>
              <motion.span className={styles.itemContent}
                whileHover={reduceMotion ? undefined : { scale: 1.08 }}
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                transition={{ type: "spring", mass: 0.1, stiffness: 150, damping: 12 }}>
                <Icon className={styles.icon} strokeWidth={1.6} aria-hidden="true" />
                <span className={styles.itemLabel}>{label}</span>
              </motion.span>
            </Link>
          );
        })}
        </div>
      </nav>
    </div>
  );
}
