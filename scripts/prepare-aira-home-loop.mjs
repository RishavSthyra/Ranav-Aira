// Same amenity HEVC profile; bake both dissolves into one decoder-friendly loop.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const argument = (name, fallback) => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const first = path.resolve(argument("first", "C:/Users/HP/Downloads/Ranav - Cloud Timelapse 4K.mp4"));
const second = path.resolve(argument("second", "C:/Users/HP/Downloads/Ranav - Night to Day Transition.mp4"));
const folder = path.join(root, "public/aira-home");
const night = path.join(folder, "night-to-day-hevc.mp4");
const loop = path.join(folder, "day-night-cycle-hevc-v1.mp4");
const poster = path.join(folder, "day-night-cycle-preview-v1.avif");
const verifyOnly = process.argv.includes("--verify-only");
const blend = .3;
const profile = ["-an", "-c:v", "hevc_qsv", "-preset", "veryslow", "-global_quality", "34", "-look_ahead", "0", "-profile:v", "main10", "-pix_fmt", "p010le", "-tag:v", "hvc1", "-fps_mode", "passthrough", "-movflags", "+faststart"];
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", value => { stdout += value; });
    child.stderr.on("data", value => { stderr += value; });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(stdout) : reject(new Error(`${command} (${code}): ${stderr}`)));
  });
}
async function probe(file) { return JSON.parse(await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file])); }
async function exists(file) { try { await stat(file); return true; } catch { return false; } }
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const sourceHashes = await Promise.all([first, second].map(async file => hash(await readFile(file))));
const sources = await Promise.all([first, second].map(probe));
const [a, b] = sources.map(source => source.streams.find(stream => stream.codec_type === "video"));
for (const stream of [a, b]) {
  assert.equal(stream.width, 4096); assert.equal(stream.height, 2304);
  assert.equal(stream.r_frame_rate, "30/1");
}
const firstJoin = Number(a.duration) - blend;
const wrapJoin = Number(a.duration) + Number(b.duration) - 2 * blend;
const duration = Number(a.duration) + Number(b.duration) - 2 * blend;
await mkdir(folder, { recursive: true });
if (!verifyOnly && !await exists(night)) {
  console.log("Compressing the complete night-to-day clip with the amenity profile");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-i", second, "-map", "0:v:0", ...profile, night]);
}
if (!verifyOnly && !await exists(loop)) {
  console.log("Encoding both 300ms joins, including the last-to-first loop seam");
  // End on A's frame immediately before the starting frame: no repeated head,
  // black frame, browser source change or camera transform at the wrap seam.
  const filters = [
    "[0:v]settb=AVTB,setpts=PTS-STARTPTS,format=yuv420p10le[a]",
    "[1:v]settb=AVTB,setpts=PTS-STARTPTS,format=yuv420p10le[b]",
    `[2:v]trim=duration=${blend},settb=AVTB,setpts=PTS-STARTPTS,format=yuv420p10le[head]`,
    `[a][b]xfade=transition=fade:duration=${blend}:offset=${firstJoin}[ab]`,
    `[ab][head]xfade=transition=fade:duration=${blend}:offset=${wrapJoin},trim=start=${blend}:end=${wrapJoin + blend},setpts=PTS-STARTPTS,format=p010le[out]`,
  ].join(";");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-filter_complex_threads", "2", "-i", first, "-i", second, "-i", first,
    "-filter_complex", filters, "-map", "[out]", ...profile, loop]);
}
if (!verifyOnly && !await exists(poster)) {
  console.log("Extracting the exact first playback frame as the AVIF preview/fallback");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-i", loop, "-map", "0:v:0", "-frames:v", "1", "-an", "-c:v", "libsvtav1", "-preset", "4", "-crf", "14", "-b:v", "0", "-pix_fmt", "yuv420p10le", poster]);
}
const encoded = [];
for (const file of [night, loop]) {
  const info = await probe(file), stream = info.streams[0];
  assert.equal(info.streams.length, 1); assert.equal(stream.codec_name, "hevc");
  assert.equal(stream.profile, "Main 10"); assert.equal(stream.codec_tag_string, "hvc1");
  assert.equal(stream.pix_fmt, "yuv420p10le"); assert.equal(stream.width, a.width);
  assert.equal(stream.height, a.height); assert.equal(stream.r_frame_rate, "30/1");
  const expectedDuration = file === night ? Number(b.duration) : duration;
  assert.equal(Number(stream.nb_frames), Math.round(expectedDuration * 30));
  assert(Math.abs(Number(stream.duration) - expectedDuration) < .001);
  await run("ffmpeg", ["-v", "error", "-xerror", "-i", file, "-f", "null", "-"]);
  const bytes = await readFile(file), atoms = [];
  for (let offset = 0; offset + 8 <= bytes.length;) {
    let size = bytes.readUInt32BE(offset);
    atoms.push(bytes.toString("ascii", offset + 4, offset + 8));
    if (size === 1) size = Number(bytes.readBigUInt64BE(offset + 8));
    if (size === 0) size = bytes.length - offset;
    assert(size >= 8 && offset + size <= bytes.length); offset += size;
  }
  assert(atoms.includes("moov") && atoms.indexOf("moov") < atoms.indexOf("mdat"));
  encoded.push({ video: `/aira-home/${path.basename(file)}`, bytes: bytes.length, sha256: hash(bytes), frames: Number(stream.nb_frames), duration: Number(stream.duration) });
}
const preview = (await probe(poster)).streams[0];
assert.equal(preview.codec_name, "av1"); assert.equal(preview.width, a.width); assert.equal(preview.height, a.height);
await run("ffmpeg", ["-v", "error", "-xerror", "-i", poster, "-f", "null", "-"]);
for (const [index, file] of [first, second].entries()) assert.equal(hash(await readFile(file)), sourceHashes[index], "Original source is untouched");
const report = { sources: [first, second].map((file, index) => ({ source: path.basename(file), bytes: Number(sources[index].format.size), sha256: sourceHashes[index], frames: Number([a, b][index].nb_frames), duration: Number([a, b][index].duration) })),
  encoder: "hevc_qsv", preset: "veryslow", icq: 34, profile: "Main 10", tag: "hvc1", width: a.width, height: a.height, frameRate: "30/1", audio: false, fastStart: true,
  crossfadeSeconds: blend, loopStartSourceSeconds: blend, order: ["cloud-timelapse", "night-to-day", "cloud-timelapse"], encoded,
  poster: `/aira-home/${path.basename(poster)}`, posterBytes: (await stat(poster)).size,
};
await writeFile(path.join(root, "data/aira-home-loop.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
