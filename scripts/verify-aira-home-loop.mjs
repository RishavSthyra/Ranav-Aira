// Inspect decoded frames around both baked joins and the final loop boundary.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const width = 320, height = 180, frameBytes = width * height * 3;
const frames = await new Promise((resolve, reject) => {
  const child = spawn("ffmpeg", ["-v", "error", "-xerror", "-i", "public/aira-home/day-night-cycle-hevc-v1.mp4", "-vf", `scale=${width}:${height}`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], { windowsHide: true });
  const chunks = []; let stderr = "";
  child.stdout.on("data", chunk => chunks.push(chunk));
  child.stderr.on("data", chunk => { stderr += chunk; });
  child.on("error", reject);
  child.on("close", code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(Error(stderr)));
});
assert.equal(frames.length, 552 * frameBytes);
const frame = index => frames.subarray(index * frameBytes, (index + 1) * frameBytes);
function difference(a, b) {
  let sum = 0;
  for (let index = 0; index < a.length; index++) sum += Math.abs(a[index] - b[index]);
  return sum / a.length;
}
const deltas = Array.from({ length: 552 }, (_, index) => difference(frame(index), frame((index + 551) % 552)));
const joins = [432, 543];
const report = { frameCount: 552, duration: 18.4,
  wrapPixelDelta: deltas[0],
  joins: joins.map(start => ({ startSeconds: start / 30, frameDeltas: deltas.slice(start, Math.min(start + 11, deltas.length)) })),
};
// A wrap must be a normal adjacent frame, not a night/day brightness jump.
assert(report.wrapPixelDelta < 5, "No hard visual cut at the last-to-first boundary (0–255 mean channel delta)");
for (const join of report.joins) assert(Math.max(...join.frameDeltas) < 10, "Each join blends over several frames instead of cutting");
await mkdir("output/aira-home-loop", { recursive: true });
const samples = [0, 429, 432, 435, 438, 441, 480, 540, 543, 546, 549, 551];
const composites = [];
for (const [index, sample] of samples.entries()) {
  const left = index % 3 * width, top = Math.floor(index / 3) * (height + 24);
  const image = await sharp(frame(sample), { raw: { width, height, channels: 3 } }).png().toBuffer();
  const label = Buffer.from(`<svg width="320" height="24"><rect width="320" height="24" fill="#18231f"/><text x="8" y="17" font-family="sans-serif" font-size="13" fill="white">Frame ${sample} / ${(sample / 30).toFixed(3)}s</text></svg>`);
  composites.push({ input: image, left, top }, { input: label, left, top: top + height });
}
await sharp({ create: { width: width * 3, height: (height + 24) * 4, channels: 3, background: "#18231f" } }).composite(composites).jpeg({ quality: 92 }).toFile("output/aira-home-loop/joins.jpg");
await writeFile("output/aira-home-loop/frame-audit.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
