// Reproducible Laurels-matched HEVC encodes; source media is never modified.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const sources = JSON.parse(await readFile(path.join(root, "data/airaAmenitySources.json"), "utf8"));
const destination = path.join(root, "public/aira-amenities");
const verifyOnly = process.argv.includes("--verify-only");

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", value => { stdout += value; });
    child.stderr.on("data", value => { stderr += value; });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(stdout) : reject(new Error(`${command} failed (${code}): ${stderr}`)));
  });
}
async function probe(file) {
  return JSON.parse(await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
}
async function exists(file) { try { await stat(file); return true; } catch { return false; } }

await mkdir(path.join(destination, "amenity-videos"), { recursive: true });
await mkdir(path.join(destination, "first-frames"), { recursive: true });
const results = [];
for (const { slug, source } of sources) {
  const input = path.join(root, "public/aira amenities", source);
  const video = path.join(destination, "amenity-videos", `${slug}.mp4`);
  const poster = path.join(destination, "first-frames", `${slug}.avif`);
  const original = await probe(input);
  const sourceStream = original.streams.find(stream => stream.codec_type === "video");
  assert.equal(sourceStream.width, 3840);
  assert.equal(sourceStream.height, 2160);
  assert.equal(sourceStream.r_frame_rate, "24/1");
  assert.equal(original.streams.length, 1, "Check audio handling before encoding a source with audio");
  console.log(`Processing ${slug} (${sourceStream.nb_frames} frames)`);
  if (!verifyOnly && !await exists(video)) {
    await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-i", input,
      "-map", "0:v:0", "-an", "-c:v", "hevc_qsv", "-preset", "veryslow",
      "-global_quality", "34", "-look_ahead", "0", "-profile:v", "main10",
      "-pix_fmt", "p010le", "-tag:v", "hvc1", "-fps_mode", "passthrough",
      "-movflags", "+faststart", video]);
  }
  if (!verifyOnly && !await exists(poster)) {
    await run("ffmpeg", ["-hide_banner", "-loglevel", "warning", "-n", "-i", input,
      "-map", "0:v:0", "-frames:v", "1", "-an", "-c:v", "libsvtav1",
      "-preset", "4", "-crf", "14", "-b:v", "0", "-pix_fmt", "yuv420p10le", poster]);
  }
  const encoded = await probe(video);
  const stream = encoded.streams[0];
  assert.equal(stream.codec_name, "hevc");
  assert.equal(stream.profile, "Main 10");
  assert.equal(stream.codec_tag_string, "hvc1");
  assert.equal(stream.pix_fmt, "yuv420p10le");
  for (const key of ["width", "height", "r_frame_rate", "nb_frames"]) assert.equal(stream[key], sourceStream[key], `${slug}: ${key}`);
  assert(Math.abs(Number(encoded.format.duration) - Number(original.format.duration)) < 0.01);
  const preview = (await probe(poster)).streams[0];
  assert.equal(preview.codec_name, "av1");
  assert.equal(preview.width, sourceStream.width);
  assert.equal(preview.height, sourceStream.height);
  // Decode every output frame, not just the metadata.
  await run("ffmpeg", ["-v", "error", "-xerror", "-i", video, "-f", "null", "-"]);
  const result = { slug, source, sourceBytes: Number(original.format.size), videoBytes: Number(encoded.format.size), posterBytes: (await stat(poster)).size, frames: Number(stream.nb_frames), duration: Number(encoded.format.duration) };
  results.push(result);
  console.log(`Verified ${slug}: ${(result.videoBytes / 1e6).toFixed(2)} MB`);
}
const report = {
  encoder: "hevc_qsv", preset: "veryslow", icq: 34, profile: "Main 10", tag: "hvc1",
  sourceBytes: results.reduce((sum, item) => sum + item.sourceBytes, 0),
  videoBytes: results.reduce((sum, item) => sum + item.videoBytes, 0),
  posterBytes: results.reduce((sum, item) => sum + item.posterBytes, 0), items: results,
};
await mkdir(path.join(root, "output"), { recursive: true });
await writeFile(path.join(root, "output/aira-amenities-encoding.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
