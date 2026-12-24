// Format the supplied logo for the conventional /favicon.ico endpoint as well.
// Keep the complete artwork and transparency; do not crop or recolor it.
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('../public/Ranav%20Group%20Logo%20Fev%20Icon.png', import.meta.url);
const sizes = [16, 32, 48, 64, 256];
const images = await Promise.all(sizes.map(size => sharp(fileURLToPath(source))
  .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png().toBuffer()));
const directory = Buffer.alloc(6 + sizes.length * 16);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
for (const [index, size] of sizes.entries()) {
  const entry = 6 + index * 16;
  directory[entry] = size === 256 ? 0 : size;
  directory[entry + 1] = size === 256 ? 0 : size;
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(images[index].length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += images[index].length;
}
await writeFile(new URL('../app/favicon.ico', import.meta.url), Buffer.concat([directory, ...images]));
console.log(`Created Ranav Group favicon (${sizes.join(', ')} px).`);
