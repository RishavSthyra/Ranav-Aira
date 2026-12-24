"use client";

import { forwardRef, useId, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Columns2, Expand, ScanLine, X } from "lucide-react";
import type { InventoryApartment } from "@/types/inventory";
import { buildWalkthroughHref } from "@/lib/walkthrough";
import { hasAiraInteriorTour } from "@/lib/aira-interior-catalog";
import UnitFloorPlanImage from "./UnitFloorPlanImage";
import AiraBalconyPlanHotspots from "./AiraBalconyPlanHotspots";
import styles from "./SelectedFlatDetailsPanel.module.css";

type SelectedFlatDetailsPanelProps = {
  apartment: InventoryApartment;
  compact?: boolean;
  desktopEnhancedCompact?: boolean;
  hideCloseButton?: boolean;
  onClose: () => void;
  onExpand: (apartment: InventoryApartment) => void;
  compareHref: string;
};

const SelectedFlatDetailsPanel = forwardRef<HTMLDivElement, SelectedFlatDetailsPanelProps>(
  function SelectedFlatDetailsPanel({
    apartment, compact = false, desktopEnhancedCompact = false,
    hideCloseButton = false, onClose, onExpand, compareHref,
  }, ref) {
    const tabsId = useId();
    const [tab, setTab] = useState<"plan" | "spaces">("plan");
    const rooms = useMemo(() => apartment.roomDimensions
      .split("|").map(part => part.trim()).filter(Boolean)
      .map((part, index) => {
        const [label, ...rest] = part.split(":");
        return {
          label: rest.length ? label.trim() : `Space ${index + 1}`,
          value: rest.length ? rest.join(":").trim() : label.trim(),
        };
      }), [apartment.roomDimensions]);
    const [planState, setPlanState] = useState<{
      src: string; status: "loaded" | "error";
    } | null>(null);
    const status = !apartment.floorPlanImage ? "error" : planState?.src === apartment.floorPlanImage
      ? planState.status : "loading";

    return (
      <div ref={ref} className={styles.panel}
        data-compact={compact && !desktopEnhancedCompact}
        data-flat-details-panel data-preserve-flat-selection="true"
        data-scroll-area="flat-details-panel"
        aria-label={`Residence ${apartment.title}`}
        onWheelCapture={event => event.stopPropagation()}
        onTouchMoveCapture={event => event.stopPropagation()}>
        <header className={styles.header}>
          <button type="button" className={styles.back} onClick={onClose}>
            <ArrowLeft size={15} />Back to filters
          </button>
          {!hideCloseButton && (
            <button type="button" onClick={onClose}
              className={styles.iconButton} aria-label="Close residence details">
              <X size={17} />
            </button>
          )}
        </header>

        <div className={styles.identity}>
          <span className={styles.eyebrow}>Selected residence</span>
          <div className={styles.titleRow}>
            <h2>{apartment.title}</h2>
            <span className={styles.status} data-status={apartment.status ?? "Unconfirmed"}>
              <i />{apartment.status ?? "Unconfirmed"}
            </span>
          </div>
          <p className={styles.residenceType}>{apartment.bhk} BHK residence</p>
          <dl className={styles.facts}>
            <div className={styles.area}><dt>Saleable area</dt>
              <dd>{apartment.areaSqft.toLocaleString("en-IN", { maximumFractionDigits: 2 })}<small>sq ft</small></dd>
            </div>
            <div><dt>Floor</dt><dd>{apartment.floorLabel || apartment.floor}</dd></div>
            <div><dt>Facing</dt><dd>{apartment.facing}</dd></div>
          </dl>
        </div>

        <div className={styles.tabs} role="tablist" aria-label="Residence information">
          {(["plan", "spaces"] as const).map((value, index) => (
            <button key={value} type="button" role="tab"
              id={`${tabsId}-${value}-tab`}
              aria-controls={`${tabsId}-${value}-panel`}
              aria-selected={tab === value} tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
              onKeyDown={event => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === "Home" ? "plan" : event.key === "End" ? "spaces" : index === 0 ? "spaces" : "plan";
                setTab(next);
                document.getElementById(`${tabsId}-${next}-tab`)?.focus();
              }}>
              {value === "plan" ? "Floor plan" : <>Spaces <span>{rooms.length}</span></>}
            </button>
          ))}
        </div>

        <div className={styles.content}>
          <div id={`${tabsId}-plan-panel`} role="tabpanel"
            aria-labelledby={`${tabsId}-plan-tab`} hidden={tab !== "plan"}
            className={styles.planSection}>
            <div className={styles.plan}>
            <button type="button" onClick={() => onExpand(apartment)} disabled={!apartment.floorPlanImage}
              className={styles.planEnlarge} aria-label={apartment.floorPlanImage ? `Enlarge ${apartment.title} floor plan` : "Floor plan not provided"}>
              {status !== "loaded" && (
                <span className={styles.planPlaceholder} role="status">
                  <ScanLine size={28} />
                  {!apartment.floorPlanImage ? "Floor plan not provided" : status === "error" ? "Floor plan unavailable" : "Preparing your floor plan"}
                </span>
              )}
              {apartment.floorPlanImage && <div className={styles.planImage} data-floor-plan-viewport>
                <UnitFloorPlanImage key={apartment.floorPlanImage} plan={apartment}
                  placeholderSrc={null} alt={`${apartment.title} floor plan`}
                  loading="eager"
                  sizes="(min-width: 1024px) 380px, 90vw"
                  onLoad={event => {
                    if (!event.currentTarget.currentSrc.startsWith("data:"))
                      setPlanState({ src: apartment.floorPlanImage, status: "loaded" });
                  }}
                  onError={() => setPlanState({ src: apartment.floorPlanImage, status: "error" })}
                  className={`object-contain mix-blend-multiply ${status === "loaded" ? "opacity-100" : "opacity-0"}`} />
              </div>}
              {apartment.floorPlanImage && <span className={styles.expandLabel}><Expand size={13} />Enlarge floor plan</span>}
            </button>
            {status === "loaded" && apartment.projectId === "aira" && apartment.specificationGroup && (
              <div className={`${styles.planImage} pointer-events-none`}>
                <AiraBalconyPlanHotspots unitNumber={apartment.flatNumber} variantId={apartment.specificationGroup} />
              </div>
            )}
            </div>
          </div>

          <section id={`${tabsId}-spaces-panel`} role="tabpanel"
            aria-labelledby={`${tabsId}-spaces-tab`} hidden={tab !== "spaces"}
            className={styles.rooms}>
            <p className={styles.dimensionLabel}>Dimensions in feet &amp; inches{apartment.projectId === "aira" ? " · CAD reference" : ""}</p>
            {rooms.length > 0 ? <ol className={styles.roomList} tabIndex={0} aria-label="Scroll room dimensions">
              {rooms.map((room, index) => (
                <li key={`${room.label}-${index}`}>
                  <span className={styles.roomNumber}>{String(index + 1).padStart(2, "0")}</span>
                  <div><span>{room.label}</span><strong>{room.value}</strong></div>
                </li>
              ))}
            </ol> : <p className={styles.empty} role="status">Room dimensions not provided.</p>}
          </section>
        </div>

        <footer className={styles.actions}>
          {apartment.projectId === "aira" && !hasAiraInteriorTour(apartment.flatNumber) ? <button type="button" disabled className={styles.walkthrough}
            title="The 05-stack interior panoramas are still being rendered.">Walkthrough coming soon</button> : <Link href={buildWalkthroughHref({ apartment })} className={styles.walkthrough}>
            Open walkthrough<ArrowUpRight size={18} />
          </Link>}
          <Link href={compareHref} className={styles.compare}>
            <Columns2 size={14} />Compare this residence
          </Link>
        </footer>
      </div>
    );
  },
);

export default SelectedFlatDetailsPanel;
