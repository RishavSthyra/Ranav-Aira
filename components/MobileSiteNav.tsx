"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ArrowUpRight, BookOpen, Menu, Phone, Send, X } from "lucide-react";
import { isSiteNavItemActive, siteNavItems } from "@/lib/site-navigation";
import { COMPACT_LAYOUT_QUERY } from "@/lib/responsive-layout";
import { TRIFECTA_LEAD_OPEN_EVENT } from "@/lib/trifecta-remote-control";
import AnimatedNavIcon from "./AnimatedNavIcon";
import styles from "./MobileSiteNav.module.css";

// Laurels' expo slide and stagger, with AIRA's own warm glass styling.
export default function MobileSiteNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const afterCloseRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const panel = panelRef.current;
    if (!dialog || !panel) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rows = panel.querySelectorAll("[data-menu-row]");
    const letters = panel.querySelectorAll("[data-menu-letter]");
    const header = panel.querySelector("header");
    const utilities = panel.querySelectorAll("[data-menu-utility]");
    const finishClose = () => {
      dialog.close();
      triggerRef.current?.focus({ preventScroll: true });
      afterCloseRef.current?.();
      afterCloseRef.current = null;
    };

    if (open) {
      if (!dialog.open) dialog.showModal();
      closeRef.current?.focus({ preventScroll: true });
      if (reduced) {
        gsap.set([dialog, panel, header, ...rows, ...letters, ...utilities], { clearProps: "all" });
        return;
      }
      gsap.set(dialog, { opacity: 0 });
      gsap.set(panel, { yPercent: 105, scaleY: 0.985, transformOrigin: "bottom center" });
      gsap.set(header, { opacity: 0, y: 10 });
      gsap.set(rows, { opacity: 0, y: 22 });
      gsap.set(letters, { opacity: 0, yPercent: 120 });
      gsap.set(utilities, { opacity:0, y:18, scale:0.92 });
      const timeline = gsap.timeline()
        .to(dialog, { opacity: 1, duration: 0.3, ease: "expo.out" }, 0)
        .to(panel, { yPercent: 0, scaleY: 1, duration: 0.82, ease: "expo.out" }, 0)
        .to(header, { opacity: 1, y: 0, duration: 0.48, ease: "expo.out" }, 0.18)
        .to(rows, { opacity: 1, y: 0, duration: 0.52, ease: "expo.out", stagger: 0.04 }, 0.24)
        .to(letters, { opacity: 1, yPercent: 0, duration: 0.56, ease: "expo.out", stagger: 0.006 }, 0.26)
        .to(utilities, { opacity:1, y:0, scale:1, duration:0.42, ease:"expo.out", stagger:0.035 }, 0.4);
      return () => { timeline.kill(); };
    }

    if (!dialog.open) return;
    if (reduced) {
      finishClose();
      return;
    }
    const timeline = gsap.timeline({ onComplete: finishClose })
      .to(utilities, { opacity:0, y:10, duration:0.18, ease:"expo.in", stagger:{ each:0.02, from:"end" } }, 0)
      .to(rows, { opacity: 0, y: 16, duration: 0.24, ease: "expo.in", stagger: { each: 0.018, from: "end" } }, 0)
      .to(panel, { yPercent: 105, scaleY: 0.985, duration: 0.48, ease: "expo.in" }, 0.08)
      .to(dialog, { opacity: 0, duration: 0.22, ease: "expo.in" }, 0.24);
    return () => { timeline.kill(); };
  }, [open]);

  useEffect(() => {
    const media = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const closeOnDesktop = () => { if (!media.matches) setOpen(false); };
    media.addEventListener("change", closeOnDesktop);
    return () => media.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <div className={styles.root} data-mobile-site-navigation>
      <button ref={triggerRef} type="button" className={styles.trigger}
        onClick={() => setOpen(true)} aria-label="Open navigation menu"
        aria-expanded={open} aria-controls="mobile-site-navigation">
        <Menu size={22} strokeWidth={1.6} aria-hidden="true" />
      </button>
      <dialog ref={dialogRef} className={styles.dialog} aria-label="Explore AIRA"
        onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
        onCancel={event => { event.preventDefault(); setOpen(false); }}
        onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <nav ref={panelRef} id="mobile-site-navigation" className={styles.panel} aria-label="Site sections">
          <header className={styles.header}>
            <div><p>AIRA BY RANAV</p><h2>Explore AIRA</h2></div>
            <button ref={closeRef} type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="Close navigation menu">
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <div className={styles.links}>
            {siteNavItems.map(item => (
              <Link key={item.href} href={item.href} prefetch={false} data-menu-row
                className={styles.link} aria-label={item.label}
                aria-current={isSiteNavItemActive(pathname, item) ? "page" : undefined}
                onClick={() => setOpen(false)}>
                <span className={styles.icon}><AnimatedNavIcon href={item.href} /></span>
                <span className={styles.label} aria-hidden="true">
                  {Array.from(item.label).map((letter, index) => <span data-menu-letter key={index}>{letter === " " ? "\u00a0" : letter}</span>)}
                </span>
                <ArrowUpRight className={styles.arrow} size={18} aria-hidden="true" />
              </Link>
            ))}
          </div>
          <div className={styles.utilities}>
            <a href="tel:+91-8088004411" data-menu-utility><Phone size={16} aria-hidden="true" />Call</a>
            <Link href="/project-overview" data-menu-utility onClick={() => setOpen(false)}><BookOpen size={16} aria-hidden="true" />Brochure</Link>
            <button type="button" data-menu-utility onClick={() => {
              afterCloseRef.current = () => window.dispatchEvent(new Event(TRIFECTA_LEAD_OPEN_EVENT));
              setOpen(false);
            }}><Send size={16} aria-hidden="true" />Enquire</button>
          </div>
        </nav>
      </dialog>
    </div>
  );
}
