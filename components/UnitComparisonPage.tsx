"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowLeftRight,
  BedDouble,
  Building2,
  Compass,
  Layers3,
  Maximize2,
  Plus,
  Ruler,
  Search,
  X,
} from "lucide-react";
import UnitFloorPlanImage from "./UnitFloorPlanImage";
import styles from "./UnitComparisonPage.module.css";
import { formatBlockLabel } from "@/lib/inventory-display";
import type { InventoryApartment } from "@/types/inventory";

const comparisonSerifClassName = "font-montserrat";
const comparisonSansClassName = "font-montserrat";

const numberFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});
const airaNumberFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const formatUnitNumber = (unit: InventoryApartment, value: number) =>
  (unit.projectId === "aira" ? airaNumberFormatter : numberFormatter).format(value);

type UnitComparisonPageProps = {
  apartments: InventoryApartment[];
  initialUnitIds?: string[];
};

function unitSummary(unit: InventoryApartment) {
  return `${unit.projectId === "aira" ? "AIRA" : formatBlockLabel(unit.tower)} · ${unit.bhk} BHK · ${formatUnitNumber(unit, unit.areaSqft)} sq ft`;
}

function parseBathroomCount(unit: InventoryApartment) {
  if (unit.projectId === "aira") return unit.bathrooms ?? null;
  const unitTypeMatch = unit.unitType.match(/\b(\d+)\s*T\b/i);
  if (unitTypeMatch) {
    return Number(unitTypeMatch[1]);
  }

  const roomLabels = unit.roomDimensions
    .split("|")
    .map((part) => part.split(":")[0]?.trim().toLowerCase())
    .filter(Boolean);

  return (
    roomLabels.filter((label) => label?.includes("toilet")).length || unit.bhk
  );
}

function SelectedUnitRow({
  index,
  unit,
  onChange,
  onRemove,
}: {
  index: number;
  unit: InventoryApartment | null;
  onChange: () => void;
  onRemove: () => void;
}) {
  if (!unit) {
    return (
      <button
        type="button"
        onClick={onChange}
        className="flex min-h-[clamp(5rem,4.5vw,8rem)] w-full items-center gap-3 rounded-xl border border-dashed border-[#717453]/45 bg-white/25 px-4 text-left transition hover:bg-white/55"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[#535730] text-white">
          <Plus className="h-3.5 w-3.5" />
        </span>
        <span>
          <span className="block text-[clamp(0.875rem,0.75vw,1.5rem)] font-semibold text-[#535730]">
            Add residence {index}
          </span>
          <span className="mt-0.5 block text-[clamp(0.6875rem,0.6vw,1.25rem)] text-black/50">
            Choose a residence to compare
          </span>
        </span>
      </button>
    );
  }

  return (
    <div className="group relative flex min-h-[clamp(5rem,4.5vw,8rem)] items-center gap-3 rounded-xl border border-[#717453]/45 bg-white/48 px-3 pr-11">
      <button
        type="button"
        onClick={onChange}
        className="absolute inset-0 rounded-xl"
        aria-label={`Change ${unit.title}`}
      />
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#535730] text-[clamp(0.75rem,0.65vw,1.375rem)] font-bold text-white">
        {index}
      </span>
      <span className="pointer-events-none relative h-12 w-14 shrink-0 lg:hidden 2xl:block">
        <UnitFloorPlanImage
          plan={unit}
          placeholderSrc={null}
          alt=""
          sizes="56px"
          className="object-contain mix-blend-multiply"
        />
      </span>
      <span className="pointer-events-none min-w-0">
        <span className="block truncate text-[clamp(0.875rem,0.75vw,1.5rem)] font-semibold text-[#535730]">
          {unit.title}
        </span>
        <span className="mt-1 block truncate text-[clamp(0.625rem,0.55vw,1.125rem)] text-black/50">
          {unitSummary(unit)}
        </span>
      </span>
      <button
        type="button"
        onClick={onRemove}
        className="absolute right-3 z-10 grid h-7 w-7 place-items-center rounded-full text-[#535730]/65 transition hover:bg-[#535730]/10 hover:text-[#535730]"
        aria-label={`Remove ${unit.title}`}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function UnitPlanCard({
  index,
  unit,
  onChoose,
  onZoom,
}: {
  index: number;
  unit: InventoryApartment | null;
  onChoose: () => void;
  onZoom: () => void;
}) {
  if (!unit) {
    return (
      <button
        type="button"
        onClick={onChoose}
        className="flex min-h-[25rem] flex-col items-center justify-center gap-3 rounded-2xl bg-white/88 text-[#535730] shadow-[0_16px_40px_rgba(50,53,31,0.08)] transition hover:bg-white"
      >
        <span className="grid h-11 w-11 place-items-center rounded-full border border-[#717453]/35">
          <Plus className="h-4 w-4" />
        </span>
        <span className="text-[clamp(0.75rem,0.65vw,1.375rem)] font-semibold uppercase tracking-[0.14em]">
          Select residence {index}
        </span>
      </button>
    );
  }

  return (
    <motion.article
      layout
      className={`${styles.planCard} grid min-w-0 overflow-hidden rounded-2xl bg-white/94 shadow-[0_16px_40px_rgba(50,53,31,0.08)]`}
    >
      <header className="flex items-center gap-3 border-b border-black/[0.06] px-5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#535730] text-[clamp(0.75rem,0.65vw,1.375rem)] font-bold text-white">
          {index}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[clamp(1rem,0.85vw,1.75rem)] font-semibold text-[#535730]">
            {unit.title}
          </span>
          <span className="mt-0.5 block truncate text-[clamp(0.625rem,0.55vw,1.125rem)] text-black/48">
            {unitSummary(unit)} · Floor {unit.floorLabel || unit.floor}
          </span>
        </span>
      </header>
      <button
        type="button"
        onClick={onZoom}
        disabled={!unit.floorPlanImage}
        className="relative min-h-0 overflow-hidden cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#717453]"
        aria-label={`Enlarge ${unit.title} floor plan`}
      >
        <UnitFloorPlanImage
          plan={unit}
          placeholderSrc={null}
          alt={`${unit.title} floor plan`}
          sizes="(max-width: 767px) 90vw, 40vw"
          className="object-contain px-7 py-4 mix-blend-multiply transition-transform duration-300 hover:scale-[1.02]"
        />
      </button>
      <footer className="mx-5 mb-3 flex items-center justify-between border-t border-[#717453]/20 pt-3 text-[clamp(0.6875rem,0.6vw,1.25rem)] font-semibold text-black/55">
        <span>{unit.status ?? "Availability unconfirmed"}</span>
        <button
          type="button"
          onClick={onZoom}
          disabled={!unit.floorPlanImage}
          className="inline-flex items-center gap-2 transition hover:text-[#535730]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Enlarge plan
        </button>
      </footer>
    </motion.article>
  );
}

function FactList({ unit }: { unit: InventoryApartment }) {
  const facts = [
    { icon: BedDouble, label: "Bedrooms", value: String(unit.bhk) },
    {
      icon: Layers3,
      label: "Bathrooms",
      value: parseBathroomCount(unit) === null ? "Not provided" : String(parseBathroomCount(unit)),
    },
    {
      icon: Ruler,
      label: "Saleable area",
      value: `${formatUnitNumber(unit, unit.areaSqft)} sq ft`,
    },
    {
      icon: Ruler,
      label: "Carpet area",
      value: `${formatUnitNumber(unit, unit.carpetAreaSqft)} sq ft`,
    },
    {
      icon: Building2,
      label: "Balcony",
      value: `${formatUnitNumber(unit, unit.balconyAreaSqft)} sq ft`,
    },
    { icon: Compass, label: "Facing", value: unit.facing },
    {
      icon: Building2,
      label: "Floor",
      value: unit.floorLabel || String(unit.floor),
    },
  ];

  return (
    <dl className="divide-y divide-black/[0.07]">
      {facts.map((fact) => {
        const Icon = fact.icon;
        return (
          <div
            key={fact.label}
            className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-2 py-2.5 text-[clamp(0.75rem,0.65vw,1.375rem)]"
          >
            <Icon className="h-3.5 w-3.5 text-[#717453]" strokeWidth={1.6} />
            <dt className="text-black/55">{fact.label}</dt>
            <dd className="text-right font-semibold text-[#4d5036]">
              {fact.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function DifferenceSummary({
  left,
  right,
}: {
  left: InventoryApartment;
  right: InventoryApartment;
}) {
  const metrics = [
    {
      label: "Saleable area",
      leftValue: left.areaSqft,
      rightValue: right.areaSqft,
      suffix: "sq ft",
    },
    {
      label: "Carpet area",
      leftValue: left.carpetAreaSqft,
      rightValue: right.carpetAreaSqft,
      suffix: "sq ft",
    },
    {
      label: "Balcony",
      leftValue: left.balconyAreaSqft,
      rightValue: right.balconyAreaSqft,
      suffix: "sq ft",
    },
    {
      label: "Floor level",
      leftValue: left.floor,
      rightValue: right.floor,
      suffix: "floors",
    },
  ];

  return (
    <section className={styles.differences}>
      <h3 className="text-center text-[clamp(0.625rem,0.55vw,1.125rem)] font-bold uppercase tracking-[0.14em] text-[#535730]">
        Key differences
      </h3>
      <div className="mt-3 divide-y divide-black/[0.07]">
        {metrics.map((metric) => {
          const difference = metric.leftValue - metric.rightValue;
          const isSame = Math.abs(difference) < 0.01;
          const leadingUnit = difference > 0 ? left : right;
          return (
            <div key={metric.label} className="py-2.5 text-center">
              <p className="text-[clamp(0.625rem,0.55vw,1.125rem)] text-black/45">{metric.label}</p>
              <p className="mt-0.5 text-[clamp(0.6875rem,0.6vw,1.25rem)] font-semibold text-[#4d5036]">
                {isSame
                  ? "Same"
                  : `${leadingUnit.title} +${formatUnitNumber(leadingUnit, Math.abs(difference))} ${metric.suffix}`}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ResidencePicker({
  apartments,
  selectedIds,
  slot,
  onClose,
  onSelect,
}: {
  apartments: InventoryApartment[];
  selectedIds: Array<string | null>;
  slot: number;
  onClose: () => void;
  onSelect: (unit: InventoryApartment) => void;
}) {
  const [search, setSearch] = useState("");
  const otherSelectedId = selectedIds[slot === 0 ? 1 : 0];
  const filteredApartments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return apartments.filter(
      (unit) =>
        unit.id !== otherSelectedId &&
        (!query ||
          [
            unit.title,
            unit.unitKey,
            unit.tower,
            unit.floorLabel,
            unit.bhk,
          ].some((value) => String(value).toLowerCase().includes(query))),
    );
  }, [apartments, otherSelectedId, search]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <motion.div
      className="fixed inset-0 z-[120]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute inset-0 bg-[#282b18]/30 backdrop-blur-[3px]"
        aria-label="Close residence selector"
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        initial={{ x: "-100%" }}
        animate={{ x: 0 }}
        exit={{ x: "-100%" }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-y-0 left-0 flex w-[min(92vw,30rem)] flex-col bg-[#efebe4] p-5 shadow-[18px_0_45px_rgba(42,45,24,0.16)] sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[clamp(0.625rem,0.55vw,1.125rem)] font-bold uppercase tracking-[0.18em] text-[#717453]">
              Residence {slot + 1}
            </p>
            <h2
              className={`${comparisonSerifClassName} mt-1 text-3xl text-[#33360f]`}
            >
              Select a residence
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-[#717453]/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <label className="mt-6 flex h-11 items-center gap-2 rounded-xl border border-[#717453]/30 bg-white/55 px-3">
          <Search className="h-4 w-4 text-[#717453]" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            autoFocus
            placeholder="Unit, floor, block or BHK"
            className="min-w-0 flex-1 bg-transparent text-[clamp(0.75rem,0.65vw,1.375rem)] outline-none placeholder:text-black/40"
          />
        </label>
        <div className="custom-scrollbar mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredApartments.map((unit) => (
            <button
              key={unit.id}
              type="button"
              onClick={() => onSelect(unit)}
              className="grid w-full grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-3 rounded-xl border border-[#717453]/22 bg-white/42 p-2 text-left transition hover:border-[#717453]/55 hover:bg-white/75"
            >
              <span className="relative h-11 w-13">
                <UnitFloorPlanImage
                  plan={unit}
                  placeholderSrc={null}
                  alt=""
                  sizes="52px"
                  className="object-contain mix-blend-multiply"
                />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[clamp(0.875rem,0.75vw,1.5rem)] font-semibold text-[#535730]">
                  {unit.title}
                </span>
                <span className="mt-1 block truncate text-[clamp(0.625rem,0.55vw,1.125rem)] text-black/50">
                  {unitSummary(unit)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </motion.section>
    </motion.div>
  );
}

function ExpandedPlanComparison({
  units,
  onClose,
}: {
  units: [InventoryApartment, InventoryApartment];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeDialog = () => {
    dialogRef.current?.close();
    onClose();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="expanded-comparison-title"
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      onKeyDown={(event) => {
        // Close is the only interactive control in this image-only dialog.
        if (event.key === "Tab") {
          event.preventDefault();
          closeButtonRef.current?.focus();
        }
      }}
      className={`${styles.expandedComparison} ${comparisonSansClassName}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-4">
        <h2 id="expanded-comparison-title" className="text-[clamp(1rem,1.2vw,2rem)] font-semibold">
          Compare floor plans
        </h2>
        <button
          type="button"
          onClick={closeDialog}
          autoFocus
          ref={closeButtonRef}
          aria-label="Close enlarged comparison"
          title="Close enlarged comparison (Esc)"
          className="grid size-12 shrink-0 place-items-center rounded-full border border-white/35 bg-white/10 transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X className="size-5" />
        </button>
      </header>
      <div className={styles.expandedPlans}>
        {units.map((unit, index) => (
          <figure key={unit.id} className="flex min-h-0 min-w-0 flex-col p-2 sm:p-4">
            <figcaption className="shrink-0 px-2 pb-3 text-center">
              <p className="break-words text-[clamp(0.875rem,1vw,1.75rem)] font-semibold">
                {index + 1}. {unit.title}
              </p>
              <p className="mt-1 text-[clamp(0.625rem,0.7vw,1.25rem)] text-white/70">
                {unit.bhk} BHK · {formatUnitNumber(unit, unit.areaSqft)} sq ft
              </p>
            </figcaption>
            <div className="relative min-h-0 flex-1">
              <UnitFloorPlanImage
                plan={unit}
                fullResolution
                placeholderSrc={null}
                alt={`${unit.title} enlarged comparison floor plan`}
                sizes="50vw"
                className="object-contain p-1 drop-shadow-[0_28px_70px_rgba(0,0,0,0.45)] sm:p-3"
              />
            </div>
          </figure>
        ))}
      </div>
    </dialog>
  );
}

export default function UnitComparisonPage({
  apartments,
  initialUnitIds = [],
}: UnitComparisonPageProps) {
  const router = useRouter();
  const isAira = apartments[0]?.projectId === "aira";
  const validInitialIds = initialUnitIds
    .filter((id) => apartments.some((unit) => unit.id === id))
    .slice(0, 2);
  const [selectedIds, setSelectedIds] = useState<Array<string | null>>([
    validInitialIds[0] ?? null,
    validInitialIds[1] ?? null,
  ]);
  const [pickerSlot, setPickerSlot] = useState<number | null>(
    validInitialIds.length === 0 ? 0 : validInitialIds.length === 1 ? 1 : null,
  );
  const [expandedUnit, setExpandedUnit] = useState<InventoryApartment | null>(
    null,
  );
  const [isComparisonExpanded, setIsComparisonExpanded] = useState(false);
  const expandComparisonButtonRef = useRef<HTMLButtonElement>(null);
  const apartmentMap = useMemo(
    () => new Map(apartments.map((unit) => [unit.id, unit])),
    [apartments],
  );
  const selectedUnits = selectedIds.map((id) =>
    id ? (apartmentMap.get(id) ?? null) : null,
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    if (isAira) url.searchParams.set("project", "aira");
    url.searchParams.delete("units");
    selectedIds.forEach((id) => {
      if (id) url.searchParams.append("units", id);
    });
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [selectedIds, isAira]);

  useEffect(() => {
    if (!expandedUnit) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpandedUnit(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expandedUnit]);

  const updateSlot = (slot: number, id: string | null) => {
    setSelectedIds((current) => {
      const next = [...current];
      next[slot] = id;
      return next;
    });
  };

  return (
    <main
      className={`${styles.page} ${comparisonSansClassName} custom-scrollbar h-[100dvh] overflow-y-auto overscroll-y-contain bg-[radial-gradient(circle_at_78%_12%,rgba(122,144,111,0.22),transparent_32%),linear-gradient(135deg,#efeee8,#dfe3da)] text-black`}
    >
      <div className={styles.layout}>
        <aside className={`${styles.sidebar} min-w-0 border-b border-[#717453]/14 bg-[#efebe4]/88 backdrop-blur-xl lg:border-b-0 lg:border-r`}>
          <p
            className={`${comparisonSerifClassName} text-2xl font-semibold tracking-[0.04em] text-[#294733]`}
          >
            {isAira ? "AIRA" : "TULA"}
          </p>
          <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.22em] text-[#717453]">
            {isAira ? "By Ranav" : "Whispers of Trees"}
          </p>
          <button
            type="button"
            onClick={() => router.push("/master-plan")}
            className="mt-8 inline-flex items-center gap-2 text-[clamp(0.75rem,0.65vw,1.375rem)] font-medium text-black/70 transition hover:text-[#535730]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to residences
          </button>
          <div className="mt-8">
            <h1
              className={`${comparisonSerifClassName} break-words text-[clamp(1.875rem,1.6vw,3.25rem)] font-semibold text-[#33360f]`}
            >
              Compare Residences
            </h1>
            <p className="mt-2 max-w-[32rem] text-[clamp(0.75rem,0.65vw,1.375rem)] leading-relaxed text-black/60">
              Side-by-side comparison of your selected homes.
            </p>
          </div>
          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[clamp(0.625rem,0.55vw,1.125rem)] font-bold uppercase tracking-[0.14em] text-[#535730]">
                Selected residences
              </h2>
              <button
                type="button"
                onClick={() => setSelectedIds([null, null])}
                className="text-[clamp(0.625rem,0.55vw,1.125rem)] font-semibold text-[#535730]/65 hover:text-[#535730]"
              >
                Clear all
              </button>
            </div>
            <div className="space-y-2">
              <SelectedUnitRow
                index={1}
                unit={selectedUnits[0]}
                onChange={() => setPickerSlot(0)}
                onRemove={() => updateSlot(0, null)}
              />
              <SelectedUnitRow
                index={2}
                unit={selectedUnits[1]}
                onChange={() => setPickerSlot(1)}
                onRemove={() => updateSlot(1, null)}
              />
            </div>
          </section>
        </aside>

        <section className={styles.content}>
          <div className={`${styles.plans} relative grid min-h-0 min-w-0`}>
            <UnitPlanCard
              index={1}
              unit={selectedUnits[0]}
              onChoose={() => setPickerSlot(0)}
              onZoom={() =>
                selectedUnits[0] && setExpandedUnit(selectedUnits[0])
              }
            />
            <UnitPlanCard
              index={2}
              unit={selectedUnits[1]}
              onChoose={() => setPickerSlot(1)}
              onZoom={() =>
                selectedUnits[1] && setExpandedUnit(selectedUnits[1])
              }
            />
            <div className="z-20 flex justify-center gap-3 md:absolute md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-6 md:flex-col">
            <button
              type="button"
              disabled={!selectedUnits[0] || !selectedUnits[1]}
              onClick={() => setSelectedIds(([left, right]) => [right, left])}
              className="grid h-12 w-12 place-items-center rounded-full border border-white/75 bg-[#535730] text-white shadow-xl transition enabled:hover:scale-105 disabled:opacity-35"
              aria-label="Swap compared residences"
              title="Swap compared residences"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!selectedUnits[0]?.floorPlanImage || !selectedUnits[1]?.floorPlanImage}
              onClick={() => setIsComparisonExpanded(true)}
              ref={expandComparisonButtonRef}
              className="grid h-12 w-12 place-items-center rounded-full border border-white/75 bg-[#535730] text-white shadow-xl transition enabled:hover:scale-105 disabled:opacity-35"
              aria-label="Enlarge both floor plans"
              title="Enlarge both floor plans"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            </div>
          </div>

          <div className={`${styles.facts} grid gap-4 rounded-2xl bg-white/84 p-5 shadow-[0_16px_40px_rgba(50,53,31,0.07)] backdrop-blur-lg`}>
            {selectedUnits[0] ? (
              <FactList unit={selectedUnits[0]} />
            ) : (
              <p className="grid min-h-32 place-items-center text-[clamp(0.75rem,0.65vw,1.375rem)] text-black/45">
                Select residence 1
              </p>
            )}
            {selectedUnits[0] && selectedUnits[1] ? (
              <DifferenceSummary
                left={selectedUnits[0]}
                right={selectedUnits[1]}
              />
            ) : (
              <div className="hidden md:block" aria-hidden="true" />
            )}
            {selectedUnits[1] ? (
              <FactList unit={selectedUnits[1]} />
            ) : (
              <p className="grid min-h-32 place-items-center text-[clamp(0.75rem,0.65vw,1.375rem)] text-black/45">
                Select residence 2
              </p>
            )}
          </div>
        </section>
      </div>

      {isComparisonExpanded && selectedUnits[0] && selectedUnits[1] ? (
        <ExpandedPlanComparison
          units={[selectedUnits[0], selectedUnits[1]]}
          onClose={() => {
            setIsComparisonExpanded(false);
            expandComparisonButtonRef.current?.focus();
          }}
        />
      ) : null}

      <AnimatePresence>
        {pickerSlot !== null ? (
          <ResidencePicker
            apartments={apartments}
            selectedIds={selectedIds}
            slot={pickerSlot}
            onClose={() => setPickerSlot(null)}
            onSelect={(unit) => {
              updateSlot(pickerSlot, unit.id);
              setPickerSlot(null);
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {expandedUnit ? (
          <motion.div
            className="fixed inset-0 z-[140] flex items-center justify-center p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              onClick={() => setExpandedUnit(null)}
              className="absolute inset-0 bg-[#202315]/78 backdrop-blur-md"
              aria-label="Close enlarged floor plan"
            />
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="pointer-events-none relative h-[88dvh] w-[92vw]"
            >
              <UnitFloorPlanImage
                plan={expandedUnit}
                fullResolution
                placeholderSrc={null}
                alt={`${expandedUnit.title} enlarged floor plan`}
                sizes="92vw"
                className="object-contain drop-shadow-[0_28px_70px_rgba(0,0,0,0.45)]"
              />
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
