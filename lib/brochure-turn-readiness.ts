/** Decode the actual mounted images, not merely an HTTP-prefetched copy. */
export function areBrochurePagesDecoded(host: HTMLElement | null, indexes: number[]) {
  return !!host && indexes.every(index => {
    const image = host.querySelector<HTMLImageElement>(`img[data-brochure-image-index="${index}"]`);
    return image?.complete && image.naturalWidth > 0 && image.dataset.brochureDecoded === "true";
  });
}

export async function waitForBrochurePages(host: HTMLElement, indexes: number[], timeoutMs = 20_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const decode = async () => {
    // Let React commit the requested window before looking up its image nodes.
    for (let attempt = 0; attempt < 6; attempt++) {
      const images = indexes.map(index => host.querySelector<HTMLImageElement>(`img[data-brochure-image-index="${index}"]`));
      if (images.every((image): image is HTMLImageElement => !!image)) {
        await Promise.all(images.map(async image => {
          await image.decode();
          if (!image.complete || !image.naturalWidth) throw new Error("A brochure image could not load");
          image.dataset.brochureDecoded = "true";
        }));
        return;
      }
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    throw new Error("Brochure page image is unavailable");
  };
  try {
    await Promise.race([decode(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Brochure page load timed out")), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}
