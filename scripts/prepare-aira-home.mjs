// Same encoding profile as the AIRA amenities; never overwrite the source.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const inputArgument = process.argv.find(value => value.startsWith("--input="));
const input = path.resolve(inputArgument?.slice("--input=".length) ?? "C:/Users/HP/Downloads/Ranav - Cloud Timelapse 4K.mp4");
const folder = path.join(root, "public/aira-home");
const video = path.join(folder, "cloud-timelapse-hevc.mp4");
const poster = path.join(folder, "cloud-timelapse-preview.avif");
const verifyOnly = process.argv.includes("--verify-only");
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
async function probe(file) {
  return JSON.parse(await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
}
async function exists(file) { try { await stat(file); return true; } catch { return false; } }
const sourceBytes = await readFile(input);
const sourceHash = createHash("sha256").update(sourceBytes).digest("hex");
const original = await probe(input);
const sourceStream = original.streams.find(stream => stream.codec_type === "video");
assert(sourceStream, "Source must contain video");
await mkdir(folder, { recursive: true });
if (!verifyOnly && !await exists(video)) {
  console.log(`Encoding ${sourceStream.width}x${sourceStream.height}, ${sourceStream.r_frame_rate}, ${sourceStream.nb_frames} frames`);
  await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-i", input,
    "-map", "0:v:0", "-an", "-c:v", "hevc_qsv", "-preset", "veryslow",
    "-global_quality", "34", "-look_ahead", "0", "-profile:v", "main10",
    "-pix_fmt", "p010le", "-tag:v", "hvc1", "-fps_mode", "passthrough",
    "-movflags", "+faststart", video]);
}
if (!verifyOnly && !await exists(poster)) {
  console.log("Encoding the original first frame as a full-resolution AVIF preview");
  await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-i", input,
    "-map", "0:v:0", "-frames:v", "1", "-an", "-c:v", "libsvtav1",
    "-preset", "4", "-crf", "14", "-b:v", "0", "-pix_fmt", "yuv420p10le", poster]);
}
const encoded = await probe(video);
const stream = encoded.streams.find(item => item.codec_type === "video");
assert.equal(encoded.streams.length, 1, "Silent background video only");
assert.equal(stream.codec_name, "hevc");
assert.equal(stream.profile, "Main 10");
assert.equal(stream.codec_tag_string, "hvc1");
assert.equal(stream.pix_fmt, "yuv420p10le");
for (const key of ["width", "height", "r_frame_rate", "nb_frames"]) assert.equal(stream[key], sourceStream[key], key);
assert(Math.abs(Number(stream.duration) - Number(sourceStream.duration)) < .01);
const preview = (await probe(poster)).streams[0];
assert.equal(preview.codec_name, "av1");
assert.equal(preview.width, sourceStream.width);
assert.equal(preview.height, sourceStream.height);
await run("ffmpeg", ["-v", "error", "-xerror", "-i", video, "-f", "null", "-"]);
const atoms = [];
const bytes = await readFile(video);
for (let offset = 0; offset + 8 <= bytes.length;) {
  let size = bytes.readUInt32BE(offset);
  const type = bytes.toString("ascii", offset + 4, offset + 8);
  if (size === 1) size = Number(bytes.readBigUInt64BE(offset + 8));
  if (size === 0) size = bytes.length - offset;
  assert(size >= 8 && offset + size <= bytes.length, "Valid MP4 atom");
  atoms.push(type); offset += size;
}
assert(atoms.includes("moov") && atoms.indexOf("moov") < atoms.indexOf("mdat"), "Fast-start metadata precedes video data");
assert.equal(createHash("sha256").update(await readFile(input)).digest("hex"), sourceHash, "Source remains unchanged");
const report = {
  source: path.basename(input), sourceBytes: sourceBytes.length, sourceSha256: sourceHash,
  video: "/aira-home/cloud-timelapse-hevc.mp4", poster: "/aira-home/cloud-timelapse-preview.avif",
  videoBytes: bytes.length, posterBytes: (await stat(poster)).size,
  encoder: "hevc_qsv", preset: "veryslow", icq: 34, profile: "Main 10", tag: "hvc1",
  width: stream.width, height: stream.height, frameRate: stream.r_frame_rate,
  frames: Number(stream.nb_frames), duration: Number(stream.duration), audio: false, fastStart: true,
  preview: { encoder: "libsvtav1", preset: 4, crf: 14, frame: 0, pixelFormat: "yuv420p10le" },
};
await writeFile(path.join(root, "data/aira-home-media.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
