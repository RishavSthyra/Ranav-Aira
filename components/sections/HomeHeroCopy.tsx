import Link from "next/link";
import { ArrowRight, Building2 } from "lucide-react";
import styles from "./HomeHeroCopy.module.css";

/** Lightweight editorial overlay; it never delays the hero's image or video. */
export default function HomeHeroCopy({ active }: { active: boolean }) {
  return (
    <div className={styles.overlay} data-home-hero-copy data-ready={active}>
      <div className={styles.scrim} aria-hidden="true" />
      <div className={styles.copy}>
        <h1 className={styles.heading}>
          <span>Where every day</span>
          <span className={styles.accent}>feels exceptional</span>
        </h1>
        <div className={styles.divider} aria-hidden="true">
          <span className={styles.shortRule} />
          <span className={styles.emblem}><Building2 size={17} strokeWidth={1.25} /></span>
          <span className={styles.longRule} />
        </div>
        <p className={styles.description}>
          Sculpted spaces. Cascading greens. A home that brings
          a little more calm to every day.
        </p>
        <Link href="/master-plan" prefetch={false} tabIndex={active ? 0 : -1}
          className={styles.cta}>
          <span>Discover your home</span>
          <ArrowRight size={20} strokeWidth={1.4} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
