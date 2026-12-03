export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That image couldn't be read. Try a different file."));
    img.src = src;
  });
}

/** Draws the chosen region of `img` into a canvas of outW x outH and returns a WebP (or JPEG) blob. */
export async function renderCrop(img, { sx, sy, sw, sh }, outW, outH) {
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  const toBlob = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.9));
  // Safari before 17 can't encode WebP and falls back to PNG; prefer JPEG then.
  let blob = await toBlob("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg");
  if (!blob) throw new Error("Couldn't prepare the image. Try a different file.");
  return blob;
}
