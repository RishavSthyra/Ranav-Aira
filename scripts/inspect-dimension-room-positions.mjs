import fs from "node:fs";
const directory = process.argv[2];
const manifest = JSON.parse(fs.readFileSync("data/interior-bareshell-48-plans-v2/manifest.json"));
const reg = JSON.parse(fs.readFileSync("data/unit-interior-minimaps.json")).plans;
const ocr = JSON.parse(fs.readFileSync(`${directory}/ocr.json`));
const info = JSON.parse(fs.readFileSync(`${directory}/index.json`));
// Inspection aid ONLY. Nearest text is NOT a verified room assignment.
for (const id of process.argv.slice(3)) {
  const record = manifest.plans.find(x => x.planId === id);
  const plan = JSON.parse(fs.readFileSync(`data/interior-bareshell-48-plans-v2/${record.manifest}`));
  const im = info.find(x => x.planId === id), c = reg[id].coordinateProjection;
  const labels = ocr.find(x => x.planId === id).lines.filter(l => /bedroom|kitchen|utility|living|foyer|study|w.i.w/i.test(l.text)).map(l => ({ name: l.text, x: l.words.reduce((s, w) => s + w.x + w.width / 2, 0) / l.words.length, y: l.words[0].y }));
  console.log(id);
  plan.panos.forEach((n, i) => {
    const x = (c.left.x * n.x + c.left.y * n.y + c.left.offset) * im.width / 100;
    const y = (c.top.x * n.x + c.top.y * n.y + c.top.offset) * im.height / 100;
    const nearby = labels.map(l => ({ ...l, d: Math.hypot(l.x - x, l.y - y) })).sort((a, b) => a.d - b.d).slice(0, 2);
    console.log(i + 1, Math.round(x), Math.round(y), nearby.map(l => `${l.name}@${Math.round(l.x)},${Math.round(l.y)}:${Math.round(l.d)}`).join(" / "));
  });
}
