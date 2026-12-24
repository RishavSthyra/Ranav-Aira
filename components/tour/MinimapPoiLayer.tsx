"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { layoutMapMarkers, nearestMapMarker, type MapMarkerPoint } from "@/lib/exterior-tour/marker-layout";

type Marker = MapMarkerPoint & { name: string; active?: boolean; disabled?: boolean };

export default function MinimapPoiLayer({ markers, onActivate, onPreview, compactDots = false }: {
  markers: Marker[];
  onActivate: (id: string) => void;
  onPreview?: (id: string | null) => void;
  compactDots?: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; marker: string; x: number; y: number; moved: boolean } | null>(null);
  const lastTouch = useRef(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const points = useMemo(() => layoutMapMarkers(markers, size.width, size.height), [markers, size]);
  const markerAt = (clientX: number, clientY: number) => {
    const rect = layer.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return undefined;
    return nearestMapMarker(markers, clientX - rect.left, clientY - rect.top, rect.width, rect.height);
  };

  return <div ref={layer} data-minimap-poi-layer className="pointer-events-none absolute inset-0 z-10">
    {points.map(point => <button
      key={point.id} type="button" data-minimap-poi={point.id}
      aria-label={`Open ${point.name}`} aria-pressed={Boolean(point.active)} title={point.name}
      disabled={point.disabled}
      onFocus={() => onPreview?.(point.id)} onBlur={() => onPreview?.(null)}
      onPointerEnter={event => { if (event.pointerType === "mouse") onPreview?.(point.id); }}
      onPointerLeave={event => { if (event.pointerType === "mouse") onPreview?.(null); }}
      onPointerDown={event => {
        event.stopPropagation();
        if (!event.isPrimary || event.pointerType === "mouse") return;
        const nearest = markerAt(event.clientX, event.clientY);
        if (!nearest || nearest.disabled) return;
        gesture.current = { id: event.pointerId, marker: nearest.id, x: event.clientX, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const start = gesture.current;
        if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 16) start.moved = true;
      }}
      onPointerUp={event => {
        event.stopPropagation();
        const start = gesture.current;
        if (!start || start.id !== event.pointerId) return;
        gesture.current = null;
        lastTouch.current = Date.now();
        event.preventDefault();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        const selected = markers.find(marker => marker.id === start.marker);
        if (selected && !selected.disabled && !start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 16) onActivate(selected.id);
      }}
      onPointerCancel={() => { gesture.current = null; lastTouch.current = Date.now(); }}
      onClick={event => {
        event.stopPropagation();
        // Keyboard activation still works; ignore the synthetic click after touch.
        if (event.detail !== 0 && Date.now() - lastTouch.current < 700) return;
        const selected = event.detail === 0 ? point : markerAt(event.clientX, event.clientY);
        if (selected && !selected.disabled) onActivate(selected.id);
      }}
      className="pointer-events-auto absolute flex h-11 w-11 touch-none select-none items-center justify-center rounded-full border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-50"
      style={{ left: size.width ? point.left : `${point.x * 100}%`, top: size.height ? point.top : `${point.y * 100}%`, transform: "translate(-50%, -50%)" }}
    ><span aria-hidden="true" className={`${compactDots ? "h-3.5 w-3.5" : "h-8 w-8"} pointer-events-none flex items-center justify-center rounded-full border-2 border-white shadow-[0_3px_10px_rgba(0,0,0,0.4)] ${point.active ? "bg-[#63b47d]" : "bg-[#183d29]"}`}><span className="h-1.5 w-1.5 rounded-full bg-white" /></span></button>)}
  </div>;
}
