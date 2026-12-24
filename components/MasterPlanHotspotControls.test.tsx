import assert from "node:assert/strict";
import test from "node:test";
import { Children, createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MasterPlanHotspotControls from "./MasterPlanHotspotControls";
import { MASTER_PLAN_HOTSPOT_KEYS } from "@/lib/master-plan-hotspots";

const stops = [1, 91, 181, 271].map((frame, index) => ({
  frame,
  key: MASTER_PLAN_HOTSPOT_KEYS[index],
}));

test("renders four accessible view dots and one short decorative connecting line, not arrows", () => {
  const html = renderToStaticMarkup(createElement(MasterPlanHotspotControls, {
    stops,
    activeHotspot: "A1",
    onSelect: () => {},
  }));
  assert.match(html, /<nav aria-label="Master plan views"/);
  assert.equal((html.match(/<button\b/g) ?? []).length, 4);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  assert.match(html, /inset-x-\[26px\].*h-px/);
  assert.doesNotMatch(html, /<svg|Previous|Next/);
  stops.forEach(({ frame }, index) => {
    assert.match(html, new RegExp(`aria-label="Go to master plan view ${index + 1}"`));
    assert.match(html, new RegExp(`data-hotspot-frame="${frame}"`));
  });
});

test("each dot selects its exact configured frame, including non-quarter stops", () => {
  const frames = [0, 92, 154, 241];
  const selected: number[] = [];
  const control = MasterPlanHotspotControls({
    stops: stops.map((stop, index) => ({ ...stop, frame: frames[index] })),
    activeHotspot: "A1",
    onSelect: (frame) => selected.push(frame),
  });
  Children.toArray(control.props.children).forEach((child) => {
    if (isValidElement<{ onClick: () => void }>(child) && child.type === "button") {
      child.props.onClick();
    }
  });
  assert.deepEqual(selected, frames);
});

test("moves the active indicator between all four views without changing the stops", () => {
  for (const stop of stops) {
    const html = renderToStaticMarkup(createElement(MasterPlanHotspotControls, {
      stops,
      activeHotspot: stop.key,
      onSelect: () => {},
    }));
    const activeButton = html.match(/<button[^>]*aria-current="step"[^>]*>/g) ?? [];
    assert.equal(activeButton.length, 1);
    assert.match(activeButton[0], new RegExp(`data-hotspot-frame="${stop.frame}"`));
  }
});

test("desktop dots use a fine ivory line without heavy outlines and keep adjacent 48px hit areas", () => {
  const control = MasterPlanHotspotControls({
    stops,
    activeHotspot: "A1",
    onSelect: () => {},
    uncontained: true,
  });
  assert.doesNotMatch(control.props.className, /border|bg-|shadow|backdrop|gap-/);
  const html = renderToStaticMarkup(control);
  assert.match(html, /inset-x-6 h-px/);
  assert.match(html, /bg-\[#f6f2e9\]/);
  assert.doesNotMatch(html, /#b99754|#d9bd7c|0_0_0_2px|h-3 w-3/);
  const buttons = Children.toArray(control.props.children).filter((child) =>
    isValidElement(child) && child.type === "button",
  );
  assert.equal(buttons.length, 4);
  buttons.forEach((button) => {
    assert.ok(isValidElement<{ className: string }>(button));
    assert.match(button.props.className, /h-12 w-12/);
    assert.doesNotMatch(button.props.className, /rounded|m[lrxy]?-|gap-/);
  });
});

test("compact screens retain the existing glass container", () => {
  const control = MasterPlanHotspotControls({
    stops,
    activeHotspot: "A1",
    onSelect: () => {},
  });
  assert.match(control.props.className, /rounded-full border/);
  assert.match(control.props.className, /backdrop-blur-xl/);
});
