"use client";

import { useRef, useState } from "react";
import { Maximize2, X } from "lucide-react";
import { AIRA_EXTERIOR_POIS, AIRA_SITE_PLAN, projectAiraExteriorPosition, type AiraExteriorPoi } from "@/data/airaExteriorMinimap";
import styles from "./AiraExteriorMinimap.module.css";

export default function AiraExteriorMinimap({ position, disabled, onNavigate }: {
  position: { x: number; y: number };
  disabled: boolean;
  onNavigate: (poi: AiraExteriorPoi) => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const player = projectAiraExteriorPosition(position);
  const close = () => { dialog.current?.close(); setExpanded(false); };
  const select = async (poi: AiraExteriorPoi) => {
    if (disabled || pending) return;
    setPending(poi.id); setError("");
    try {
      if (await onNavigate(poi)) close();
      else setError("That view isn’t ready. Please try again.");
    } catch { setError("Couldn’t open that view. Please try again."); }
    finally { setPending(null); }
  };
  const playerDot = <span className={styles.player} data-aira-map-player title="Your approximate position" aria-label="Your approximate position" role="img"
    style={{ left: `${player.x * 100}%`, top: `${player.y * 100}%` }} />;

  return <>
    <button type="button" className={styles.compact} data-aira-exterior-minimap aria-label="Open AIRA exterior site map"
      onClick={() => { setExpanded(true); dialog.current?.showModal(); }}>
      <span className={styles.compactImage}>
        <span className={styles.heading}>
        <span className={styles.follow} style={{ transform: `translate(${(0.5 - player.x) * 132}%, ${(0.5 - player.y) * 132}%) scale(1.32)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={AIRA_SITE_PLAN.thumbnail} alt="AIRA exterior site plan" width={AIRA_SITE_PLAN.width} height={AIRA_SITE_PLAN.height} draggable={false} />
        </span>
        </span>
        <span className={styles.rim} />
        <span className={styles.centerDot} />
      </span>
      <span className={styles.expandIcon} aria-hidden="true"><Maximize2 size={14} /></span>
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-label="AIRA exterior site map"
      onClose={() => setExpanded(false)} onCancel={() => setExpanded(false)}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <button type="button" className={styles.close} aria-label="Close exterior site map" onClick={close} autoFocus><X size={26} /></button>
        {expanded && <>
          <div className={styles.map}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={AIRA_SITE_PLAN.image} alt="AIRA site plan with numbered points of interest" width={AIRA_SITE_PLAN.width} height={AIRA_SITE_PLAN.height} draggable={false} />
            {AIRA_EXTERIOR_POIS.map((poi, index) => <button type="button" key={poi.id} data-aira-map-poi={poi.id}
              className={styles.marker} title={poi.name} aria-label={`Visit ${poi.name}`} disabled={disabled || !!pending}
              style={{ left: `${poi.point[0] / AIRA_SITE_PLAN.referenceWidth * 100}%`, top: `${poi.point[1] / AIRA_SITE_PLAN.referenceHeight * 100}%` }}
              onClick={() => void select(poi)}><span>{index + 1}</span></button>)}
            {playerDot}
          </div>
          {error && <p className={styles.error} role="status">{error}</p>}
        </>}
    </dialog>
  </>;
}
