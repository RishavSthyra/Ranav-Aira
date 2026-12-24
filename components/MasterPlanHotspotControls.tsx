import type { MasterPlanHotspotKey } from "@/lib/master-plan-hotspots";

export type MasterPlanHotspotStop = {
  frame: number;
  key: MasterPlanHotspotKey;
};

export default function MasterPlanHotspotControls({
  stops,
  activeHotspot,
  onSelect,
  uncontained = false,
}: {
  stops: readonly MasterPlanHotspotStop[];
  activeHotspot: MasterPlanHotspotKey;
  onSelect: (frame: number) => void;
  uncontained?: boolean;
}) {
  return (
    <nav
      aria-label="Master plan views"
      data-master-plan-stage-controls
      className={`pointer-events-auto relative inline-flex items-center ${
        uncontained
          ? "isolate"
          : "rounded-full border border-white/25 bg-[#343a32]/35 px-1 shadow-[0_3px_14px_rgba(0,0,0,0.12)] backdrop-blur-xl"
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
          uncontained
            ? "inset-x-6 h-px bg-[#f6f2e9]/60 shadow-[0_1px_4px_rgba(32,36,29,0.3)]"
            : "inset-x-[26px] h-px bg-[#f5efdf]/45"
        }`}
      />
      {stops.map((stop, index) => (
        <button
          key={`${stop.key}-${stop.frame}`}
          type="button"
          aria-label={`Go to master plan view ${index + 1}`}
          aria-current={activeHotspot === stop.key ? "step" : undefined}
          title={`View ${index + 1}`}
          data-hotspot-frame={stop.frame}
          onClick={() => onSelect(stop.frame)}
          // The invisible, rectangular targets meet with no gaps, so nearby
          // clicks also select a dot instead of falling through to the stage.
          className={`group relative inline-flex shrink-0 cursor-pointer touch-manipulation items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-[#f5efdf] focus-visible:ring-offset-2 ${
            uncontained ? "h-12 w-12 focus-visible:ring-offset-transparent" : "h-11 w-11 focus-visible:ring-offset-[#343a32]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none relative rounded-full transition-[width,height,background-color,box-shadow] duration-200 motion-reduce:transition-none ${
              uncontained
                ? activeHotspot === stop.key
                  ? "h-2 w-2 bg-[#f6f2e9] shadow-[0_0_0_3px_rgba(246,242,233,0.18),0_1px_5px_rgba(32,36,29,0.3)]"
                  : "h-1.5 w-1.5 bg-[#f6f2e9]/85 shadow-[0_1px_4px_rgba(32,36,29,0.3)] group-hover:h-2 group-hover:w-2 group-hover:bg-[#f6f2e9]"
                : activeHotspot === stop.key
                ? "h-2.5 w-2.5 bg-[#f5efdf] shadow-[0_0_0_4px_rgba(245,239,223,0.2)]"
                : "h-1.5 w-1.5 bg-[#c7c9bb] ring-2 ring-[#6a7064] group-hover:bg-[#f5efdf]"
            }`}
          />
        </button>
      ))}
    </nav>
  );
}
