import type { InventoryFacing } from "@/types/inventory";

const FACING_BEARINGS: Record<InventoryFacing, number> = {
  North: 0,
  East: 90,
  South: 180,
  West: 270,
};

const FACING_LABELS: Record<
  InventoryFacing,
  { letter: string; x: number; y: number }
> = {
  North: { letter: "N", x: 50, y: 14 },
  East: { letter: "E", x: 89, y: 55 },
  South: { letter: "S", x: 50, y: 98 },
  West: { letter: "W", x: 10, y: 55 },
};

/** Indicates the unit's recorded facing, not a georeferenced image bearing. */
export default function FloorPlanFacingCompass({
  facing,
}: {
  facing: InventoryFacing;
}) {
  const label = FACING_LABELS[facing];

  return (
    <div
      role="img"
      aria-label={`Unit faces ${facing}`}
      className="flex shrink-0 flex-col items-center text-[#fbfaf4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]"
    >
      <svg
        viewBox="0 0 100 100"
        className="h-16 w-16 shrink-0 sm:h-20 sm:w-20"
        aria-hidden="true"
      >
        <circle cx="50" cy="50" r="27" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M50 17V23M50 77V83M17 50H23M77 50H83"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <text
          x={label.x}
          y={label.y}
          textAnchor="middle"
          fontSize="15"
          fontFamily="Arial, sans-serif"
          fontWeight="700"
          fill="currentColor"
        >
          {label.letter}
        </text>
        <g
          transform={`rotate(${FACING_BEARINGS[facing]} 50 50)`}
          data-facing-needle={facing}
        >
          <path d="M50 27 66 67 50 57 34 67Z" fill="currentColor" />
        </g>
      </svg>
      <svg viewBox="0 0 100 12" className="h-2 w-14 sm:w-16" aria-hidden="true">
        <path d="M5 9H95M17 9V5M50 9V3M83 9V5" fill="none" stroke="currentColor" strokeWidth="4" />
      </svg>
      <p className="mt-1 whitespace-nowrap text-[11px] font-medium leading-tight sm:text-xs">
        {facing} facing
      </p>
    </div>
  );
}
