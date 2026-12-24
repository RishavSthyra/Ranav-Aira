import { events, type Viewer, type Position } from "@photo-sphere-viewer/core";
import { balconyMaxHorizontalFov, clampBalconyView, getBalconyViewLimits, type BalconyViewLimits } from "@/lib/balcony-view-limits";

/** One guard for drag, touch, keyboard, inertia, gyro, joystick and remote rotate. */
export function installBalconyViewLimits(viewer: Viewer) {
  let limits: BalconyViewLimits | null = null;
  let enforcing = false;
  const originalMinFov = viewer.config.minFov ?? 30;
  // PSV 5.14 exposes these dynamics at runtime but omits them from public types.
  // Updating them stops inertia at the boundary before the next frame is drawn.
  const motion = (viewer as Viewer & { dynamics: {
    position: { setValue(position: Position): boolean };
    roll: { setValue(value: number): boolean };
  } }).dynamics;

  const fitZoom = () => {
    if (!limits) return;
    const maxHFov = balconyMaxHorizontalFov(limits);
    const maxVFov = viewer.dataHelper.hFovToVFov(maxHFov);
    // Very wide windows may require a narrower lens than the normal indoor minimum.
    const minFov = Math.min(originalMinFov, Math.max(1, maxVFov - 0.1));
    if (viewer.config.minFov !== minFov) viewer.setOption("minFov", minFov);
    if (viewer.state.hFov > maxHFov + 0.0001)
      viewer.zoom(viewer.dataHelper.fovToZoomLevel(maxVFov));
  };
  const clamp = (position: Position) => limits
    ? clampBalconyView(position, limits, viewer.state.hFov, viewer.state.vFov) : position;
  const enforce = () => {
    if (!limits || enforcing) return;
    enforcing = true;
    try {
      fitZoom();
      const current = viewer.getPosition(), safe = clamp(current);
      if (Math.abs(current.yaw-safe.yaw)>1e-8 || Math.abs(current.pitch-safe.pitch)>1e-8)
        motion.position.setValue(safe);
      if (viewer.state.roll !== 0) motion.roll.setValue(0);
      // Observable diagnostics for regression tests, not a production UI/debug tool.
      viewer.container.dataset.balconyLimits = JSON.stringify({ ...limits, ...viewer.getPosition(), hFov:viewer.state.hFov, vFov:viewer.state.vFov });
    } finally { enforcing = false; }
  };
  const loaded = (event: events.PanoramaLoadedEvent) => {
    limits = getBalconyViewLimits(event.data.panorama);
    if (!limits) {
      delete viewer.container.dataset.balconyLimits;
      if (viewer.config.minFov !== originalMinFov) viewer.setOption("minFov", originalMinFov);
    } else {
      // Before the first rendered frame, including direct/deep-link initialization.
      motion.position.setValue({yaw:(limits.minYaw+limits.maxYaw)/2, pitch:0});
      enforce();
    }
  };
  const rotate = (event: events.BeforeRotateEvent) => {
    if (limits) { fitZoom(); event.position = clamp(event.position); }
  };
  const animate = (event: events.BeforeAnimateEvent) => {
    if (!limits) return;
    fitZoom();
    const minZoom = viewer.dataHelper.fovToZoomLevel(viewer.dataHelper.hFovToVFov(balconyMaxHorizontalFov(limits)));
    if (event.zoomLevel !== undefined) event.zoomLevel = Math.max(event.zoomLevel, minZoom);
    if (event.position) event.position = clamp(event.position);
  };
  const position = (event: events.PositionUpdatedEvent) => {
    enforce();
    // Later React/sync listeners must receive the clamped value, not overshoot.
    if (limits) Object.assign(event.position, viewer.getPosition());
  };
  viewer.addEventListener(events.PanoramaLoadedEvent.type, loaded);
  viewer.addEventListener(events.BeforeRotateEvent.type, rotate);
  viewer.addEventListener(events.BeforeAnimateEvent.type, animate);
  viewer.addEventListener(events.PositionUpdatedEvent.type, position);
  viewer.addEventListener(events.ZoomUpdatedEvent.type, enforce);
  viewer.addEventListener(events.SizeUpdatedEvent.type, enforce);
  viewer.addEventListener(events.RollUpdatedEvent.type, enforce);
  return () => {
    viewer.removeEventListener(events.PanoramaLoadedEvent.type, loaded);
    viewer.removeEventListener(events.BeforeRotateEvent.type, rotate);
    viewer.removeEventListener(events.BeforeAnimateEvent.type, animate);
    viewer.removeEventListener(events.PositionUpdatedEvent.type, position);
    viewer.removeEventListener(events.ZoomUpdatedEvent.type, enforce);
    viewer.removeEventListener(events.SizeUpdatedEvent.type, enforce);
    viewer.removeEventListener(events.RollUpdatedEvent.type, enforce);
    delete viewer.container.dataset.balconyLimits;
  };
}
