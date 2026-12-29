import type { InteriorDeveloperConfig } from "@/types/developer-config";

export type InteriorViewPosition = { yaw: number; pitch: number };
type ScheduleViewUpdate = (callback: () => void) => () => void;
const INITIAL_VIEW: InteriorViewPosition = { yaw: 0, pitch: 0 };

/** Camera frames stay in PSV; only the small control rail subscribes to this.
 * Coalesce events without making the complete minimap/tour tree rerender. */
export function createInteriorViewStore(schedule: ScheduleViewUpdate = callback => {
  const timer = globalThis.setTimeout(callback, 80);
  return () => globalThis.clearTimeout(timer);
}) {
  let snapshot = INITIAL_VIEW;
  let latest = snapshot;
  let cancelScheduled: (() => void) | undefined;
  let generation = 0;
  const listeners = new Set<() => void>();
  const cancel = () => {
    generation++;
    cancelScheduled?.();
    cancelScheduled = undefined;
  };
  const flush = () => {
    cancel();
    if (snapshot.yaw === latest.yaw && snapshot.pitch === latest.pitch) return;
    snapshot = latest;
    listeners.forEach(listener => listener());
  };
  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => INITIAL_VIEW,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update: (position: InteriorViewPosition, immediate = false) => {
      if (!Number.isFinite(position.yaw) || !Number.isFinite(position.pitch)) return;
      latest = { yaw: position.yaw, pitch: position.pitch };
      if (immediate) { flush(); return; }
      if (cancelScheduled || (snapshot.yaw === latest.yaw && snapshot.pitch === latest.pitch)) return;
      const scheduledGeneration = generation;
      cancelScheduled = schedule(() => { if (generation === scheduledGeneration) flush(); });
    },
    cancel,
  };
}

export type InteriorViewStore = ReturnType<typeof createInteriorViewStore>;

/** One speculative worker at a time. Movement invalidates queued/in-flight
 * work; a fresh run starts only after the latest view has been idle. */
export function createIdlePanoWarmup({
  run, canRun, schedule = callback => {
    const timer = globalThis.setTimeout(callback, 800);
    return () => globalThis.clearTimeout(timer);
  },
}: {
  run: (isCurrent: () => boolean) => Promise<void>;
  canRun: () => boolean;
  schedule?: ScheduleViewUpdate;
}) {
  let revision = 0, running = false, disposed = false;
  let cancelScheduled: (() => void) | undefined;
  const request = () => {
    if (disposed) return;
    revision++;
    cancelScheduled?.();
    cancelScheduled = undefined;
    if (running || !canRun()) return;
    const currentRevision = revision;
    cancelScheduled = schedule(() => {
      if (disposed || currentRevision !== revision || !canRun()) return;
      cancelScheduled = undefined;
      running = true;
      const isCurrent = () => !disposed && revision === currentRevision && canRun();
      void Promise.resolve().then(() => isCurrent() ? run(isCurrent) : undefined)
        .catch(() => { /* Speculation never prevents explicit navigation. */ })
        .finally(() => {
          running = false;
          if (!disposed && currentRevision !== revision) request();
        });
    });
  };
  return {
    request,
    cancel: () => { disposed = true; revision++; cancelScheduled?.(); cancelScheduled = undefined; },
  };
}

export function getInteriorModeNodes(config: InteriorDeveloperConfig, bareShell: boolean) {
  return bareShell
    ? [...config.bareShellNodes, ...(config.bareShellBalconyNodes ?? [])]
    : [...config.furnishedNodes, ...(config.balconyNodes ?? [])];
}

/** Only explicit, complete upload manifests can skip the entry-time scan.
 * Metadata/images for the selected pano are still fetched and failures surface. */
export function getVerifiedInteriorNodeIds(
  nodes: ReadonlyArray<{ id: string }>, verifiedNodeIds?: readonly string[],
): Set<string> | null {
  if (!verifiedNodeIds || !nodes.length) return null;
  const verified = new Set(verifiedNodeIds);
  return nodes.every(node => verified.has(node.id)) ? new Set(nodes.map(node => node.id)) : null;
}
