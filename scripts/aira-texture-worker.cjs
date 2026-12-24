const sharpModule = import('sharp');
// Offline texture conversion only; original alpha and image aspect are retained.
process.on('message', async ({ image, size }) => {
  try {
    const { default: sharp } = await sharpModule;
    const { data, info } = await sharp(image)
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
    process.send({ data, width: info.width, height: info.height });
  } catch (error) { process.send({ error: error.message }); }
});
