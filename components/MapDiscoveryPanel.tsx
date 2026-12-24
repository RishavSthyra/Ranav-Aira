"use client";

import { memo, useEffect, useId, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, MapPin, RotateCcw, Search, Star, X } from "lucide-react";
import { buildDistanceHistogram, DISCOVERY_MAX_DISTANCE_KM, reviewSnapshot, type DiscoveryFilters } from "@/lib/poi-discovery";
import styles from "./MapDiscoveryPanel.module.css";

export type MapPlaceRow = {
  id: number;
  name: string;
  category: string;
  image: string;
  hasPhoto: boolean;
  distance: string;
  duration: string;
  rating?: number;
  reviewCount?: number;
  reviewSource?: string;
};

export const MapPlaceList = memo(function MapPlaceList({ rows, selectedId, onSelect, emptyMessage }: {
  rows: MapPlaceRow[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  emptyMessage: string;
}) {
  return (
    <div className={styles.placeList}>
      {rows.map(row => (
        <button key={row.id} type="button" className={styles.place}
          data-selected={selectedId === row.id} onClick={() => onSelect(row.id)}
          aria-label={`View ${row.name}`}>
          <span className={styles.photo}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={row.image} alt={row.hasPhoto ? row.name : "Photo unavailable"} loading="lazy" decoding="async" />
            {row.rating ? <span className={styles.rating} title={`Tripadvisor · ${row.reviewCount ?? 0} reviews`}><Star size={11} aria-hidden="true" />{row.rating.toFixed(1)}</span> : null}
          </span>
          <span className={styles.placeBody}>
            <span className={styles.placeName}>{row.name}</span>
            <span className={styles.categoryLabel}>{row.category}</span>
            {row.reviewCount && row.reviewSource ? <span className={styles.reviewCaption} title={`Checked ${reviewSnapshot.checkedOn}`}>{row.reviewCount.toLocaleString()} reviews · Tripadvisor</span> : null}
            <span className={styles.metrics}>
              <span><MapPin aria-hidden="true" />{row.distance}</span>
              {row.duration !== "Route on selection" ? <span>{row.duration}</span> : null}
            </span>
          </span>
        </button>
      ))}
      {!rows.length ? <p className={styles.empty}>{emptyMessage}</p> : null}
    </div>
  );
});

export function MapDistanceFilter({ values, range, onChange }: {
  values: number[];
  range: [number, number];
  onChange: (range: [number, number]) => void;
}) {
  const id = useId();
  const bins = useMemo(() => buildDistanceHistogram(values), [values]);
  const peak = Math.max(1, ...bins);
  const maxKm = DISCOVERY_MAX_DISTANCE_KM;
  const update = (index: 0 | 1, next: number) => {
    if (!Number.isFinite(next)) return;
    const value = Math.round(Math.max(0, Math.min(maxKm, next)) * 10) / 10;
    onChange(index === 0 ? [Math.min(value, range[1]), range[1]] : [range[0], Math.max(value, range[0])]);
  };
  return (
    <fieldset className={styles.distanceFilter}>
      <legend>Distance from AIRA</legend>
      <div className={styles.histogram} role="img" aria-label={bins.map((count, index) => `${(index * maxKm / bins.length).toFixed(1)} to ${((index + 1) * maxKm / bins.length).toFixed(1)} km: ${count} places`).join('; ')}>
        {bins.map((count, index) => <span key={index}
          data-in-range={index * maxKm / bins.length <= range[1] && (index + 1) * maxKm / bins.length >= range[0]}
          style={{ height: `${count ? Math.max(5, count / peak * 100) : 0}%` }}
          title={`${count} places · ${(index * maxKm / bins.length).toFixed(1)}–${((index + 1) * maxKm / bins.length).toFixed(1)} km`} />)}
      </div>
      <div className={styles.distanceSlider} style={{ "--range-start": `${range[0] / maxKm * 100}%`, "--range-end": `${range[1] / maxKm * 100}%` } as CSSProperties}>
        <div className={styles.distanceTrack} aria-hidden="true"><span /></div>
        <input type="range" min={0} max={maxKm} step={0.1} value={range[0]} aria-label="Minimum distance from AIRA" aria-valuetext={`${range[0]} kilometres`} onChange={event => update(0, Number(event.target.value))} />
        <input type="range" min={0} max={maxKm} step={0.1} value={range[1]} aria-label="Maximum distance from AIRA" aria-valuetext={`${range[1]} kilometres`} onChange={event => update(1, Number(event.target.value))} />
      </div>
      <div className={styles.distanceAxis} aria-hidden="true"><span>0 km</span><span>{maxKm / 2} km</span><span>{maxKm} km</span></div>
      <div className={styles.distanceFields}>
        <label htmlFor={`${id}-min`}>Minimum<div><input id={`${id}-min`} type="number" min={0} max={range[1]} step={0.1} value={range[0]} onChange={event => update(0, Number(event.target.value))} /><span>km</span></div></label>
        <label htmlFor={`${id}-max`}>Maximum<div><input id={`${id}-max`} type="number" min={range[0]} max={maxKm} step={0.1} value={range[1]} onChange={event => update(1, Number(event.target.value))} /><span>km</span></div></label>
      </div>
    </fieldset>
  );
}

type CategoryGridProps = {
  categories: Array<{ id: string; label: string; active: boolean; icon: ComponentType<{ className?: string }> }>;
  onToggle: (id: string) => void;
};

export function MapCategoryGrid({ categories, onToggle }: CategoryGridProps) {
  return (
    <div className={styles.categories} role="group" aria-label="Place categories">
      {categories.map(({ id, label, active, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={active} onClick={() => onToggle(id)} className={styles.category}>
          <span className={styles.iconBadge}><Icon className={styles.categoryIcon} /></span>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export default function MapDiscoveryPanel({ categories, onToggle, onClear, onClose, controls, children, resultCount, filters, onFiltersChange, distanceValues, onSelectAll }: CategoryGridProps & {
  onClear: () => void;
  onClose: () => void;
  controls: ReactNode;
  children: ReactNode;
  resultCount: number;
  filters: DiscoveryFilters;
  onFiltersChange: (filters: DiscoveryFilters) => void;
  distanceValues: number[];
  onSelectAll: () => void;
}) {
  const [placesOpen, setPlacesOpen] = useState(false);
  const placesId = useId();
  const exploreRef = useRef<HTMLButtonElement>(null);
  const closePlacesRef = useRef<HTMLButtonElement>(null);
  const wasPlacesOpen = useRef(false);

  useEffect(() => {
    if (placesOpen) closePlacesRef.current?.focus();
    else if (wasPlacesOpen.current) exploreRef.current?.focus();
    wasPlacesOpen.current = placesOpen;
  }, [placesOpen]);

  const closePlaces = () => {
    setPlacesOpen(false);
  };

  return (
    <aside className={styles.guide} aria-label="Explore the neighbourhood" data-places-open={placesOpen}
      onKeyDown={(event) => {
        if (event.key === "Escape" && placesOpen) {
          event.stopPropagation();
          closePlaces();
        }
      }}>
      <div data-map-panel="filters" className={styles.filters}>
        <header className={styles.header}>
          <h2>Filters</h2>
          <div className={styles.actions}>
            <button type="button" className={styles.resetButton} onClick={onClear} aria-label="Reset all map filters"><RotateCcw size={14} /><span>Reset</span></button>
            <button type="button" onClick={onClose} aria-label="Close sidebar"><X size={19} /></button>
          </div>
        </header>
        <div className={styles.filterBody}>
          <label className={styles.discoverySearch}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search nearby places" placeholder="Search a place or category" value={filters.query} onChange={event => onFiltersChange({ ...filters, query: event.target.value })} /></label>
          <MapDistanceFilter values={distanceValues} range={filters.distanceRange} onChange={distanceRange => onFiltersChange({ ...filters, distanceRange })} />
          <div className={styles.sectionHeading}><p className={styles.filterLabel}>Type of place</p><button type="button" onClick={onSelectAll}>Select all</button></div>
          <MapCategoryGrid categories={categories} onToggle={onToggle} />
          <p className={styles.filterLabel}>Sort &amp; map view</p>
          <div className={styles.controls}>{controls}</div>
        </div>
      </div>
      <button ref={exploreRef} type="button" className={styles.exploreTab}
        hidden={placesOpen}
        aria-expanded={placesOpen} aria-controls={placesId}
        aria-label="Explore nearby places"
        onClick={() => setPlacesOpen(true)}>
        <MapPin size={18} aria-hidden="true" />
        <span>Explore nearby</span>
        <ChevronLeft size={15} aria-hidden="true" />
      </button>
      <section id={placesId} data-map-panel="places" aria-label="Nearby places"
        aria-hidden={!placesOpen} inert={!placesOpen} className={styles.directory}>
        <header className={styles.placesHeader}>
          <div><h2>Explore nearby</h2><p>{resultCount} {resultCount === 1 ? "place" : "places"} around AIRA</p></div>
          <button ref={closePlacesRef} type="button" className={styles.closePlaces} onClick={closePlaces} aria-label="Close nearby places"><X size={18} aria-hidden="true" /></button>
        </header>
        {children}
      </section>
    </aside>
  );
}
