import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";

const theme = postcss.parse(readFileSync("components/MasterPlanGlass.module.css", "utf8"));
const filters = postcss.parse(readFileSync("components/MasterPlanFilters.module.css", "utf8"));
const details = postcss.parse(readFileSync("components/SelectedFlatDetailsPanel.module.css", "utf8"));
const tokens = new Map<string, string>();
const mobileTokens = new Map<string, string>();
theme.walkRules(".theme", rule => {
  const target = rule.parent?.type === "root" ? tokens : mobileTokens;
  rule.walkDecls(declaration => { target.set(declaration.prop, declaration.value); });
});

function resolveToken(name: string, palette = tokens): string {
  const value = palette.get(name) ?? tokens.get(name);
  assert(value, `Missing ${name}`);
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? resolveToken(reference[1], palette) : value;
}

test("desktop glass retains its opacity while selected controls use light beige instead of green", () => {
  assert.equal(tokens.get("--mp-glass-background"), "rgb(255 255 255 / 60%)");
  assert.match(readFileSync("components/MasterPlanLayout.tsx", "utf8"), /bg-white\/68/);
  assert.equal(tokens.get("--mp-glass-blur"), "blur(24px) saturate(.85)");
  assert.equal(tokens.get("--mp-glass-active-background"), "#f2e6d0");
  assert.equal(resolveToken("--mp-glass-active-ink"), "#66513c");
  for (const css of [theme, filters, details]) assert.doesNotMatch(css.toString(), /#(?:294733|1b3021|203625)\b/i);
});

test("all sidebar text matches the exact Compare Flats colour on desktop and mobile", () => {
  const button = readFileSync("components/MasterPlanLayout.tsx", "utf8")
    .split("\n").find(line => line.includes("bg-white/68"))!;
  const textColour = /text-\[(#[\da-f]{6})\]/i.exec(button)![1];
  for (const palette of [tokens, mobileTokens]) {
    for (const token of ["--mp-glass-ink", "--mp-glass-muted", "--mp-glass-accent", "--mp-glass-active-ink"]) {
      assert.equal(resolveToken(token, palette), textColour, token);
    }
  }
});

test("mobile and touch-tablet panes are brighter and less transparent than desktop", () => {
  let responsive = false;
  theme.walkAtRules("media", rule => {
    if (rule.params.includes("max-width: 1023px")
      && rule.params.includes("max-width: 1366px")
      && rule.params.includes("pointer: coarse")) responsive = true;
  });
  assert(responsive);
  assert.equal(mobileTokens.get("--mp-glass-background"), "rgb(250 247 241 / 94%)");
  assert.equal(mobileTokens.get("--mp-glass-control"), "rgb(255 252 246 / 76%)");
});

test("desktop panes, mobile sheet and selected residence share one glass theme", () => {
  for (const [css, selectors] of [[filters, [".card", ".results", ".compactShell", ".compactStack"]], [details, [".panel"]]] as const) {
    for (const selector of selectors) {
      let found = false;
      css.walkRules(selector, rule => {
        rule.walkDecls("composes", declaration => {
          if (declaration.value === 'theme from "./MasterPlanGlass.module.css"') found = true;
        });
      });
      assert(found, `${selector} composes the shared theme`);
    }
  }
});

test("every shared glass variable used by either sidebar is defined", () => {
  for (const css of [filters, details]) {
    css.walkDecls(declaration => {
      for (const match of declaration.value.matchAll(/var\((--mp-glass-[\w-]+)\)/g)) {
        assert(tokens.has(match[1]), `Missing ${match[1]}`);
      }
    });
  }
});

test("matched text retains normal-text contrast on bright mobile panels and beige selected buttons", () => {
  const luminance = (rgb: number[]) => rgb.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const rgb = (hex: string) => hex.slice(1).match(/../g)!.map(channel => parseInt(channel, 16));
  const background = luminance([250 * 0.94, 247 * 0.94, 241 * 0.94]);
  for (const token of ["--mp-glass-ink", "--mp-glass-muted"]) {
    const foreground = luminance(rgb(resolveToken(token, mobileTokens)));
    assert((background + 0.05) / (foreground + 0.05) >= 4.5, token);
  }
  assert((luminance(rgb(tokens.get("--mp-glass-active-background")!)) + 0.05)
    / (luminance(rgb(resolveToken("--mp-glass-active-ink"))) + 0.05) >= 4.5);
});
