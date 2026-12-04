export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Your browser can't open this image. If it is HEIC or RAW, export it as JPG or PNG first."));
    img.src = src;
  });
}

/**
 * Draws `img` as placed in the crop frame (frame pixels) onto an outW x outH
 * canvas. Where the image doesn't cover the frame, a blurred, cover-scaled copy
 * fills the gap. Re-encodes until the result is under maxBytes.
 */
export async function renderFrame(img, { left, top, width, height, frameW, frameH }, outW, outH, maxBytes = 7.5 * 1024 * 1024) {
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  const k = outW / frameW;
  if (left > 0.5 || top > 0.5 || left + width < frameW - 0.5 || top + height < frameH - 0.5) {
    const cover = Math.max(outW / img.naturalWidth, outH / img.naturalHeight) * 1.15;
    const cw = img.naturalWidth * cover;
    const ch = img.naturalHeight * cover;
    ctx.filter = `blur(${Math.round(outW / 40)}px) brightness(0.8)`;
    ctx.drawImage(img, (outW - cw) / 2, (outH - ch) / 2, cw, ch);
    ctx.filter = "none";
  }
  ctx.drawImage(img, left * k, top * k, width * k, height * k);
  return encode(canvas, maxBytes);
}

async function encode(canvas, maxBytes) {
  const toBlob = (type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));
  // Safari before 17 can't encode WebP and falls back to PNG; prefer JPEG then.
  const webp = await toBlob("image/webp", 0.9);
  const type = webp?.type === "image/webp" ? "image/webp" : "image/jpeg";
  let q = 0.9;
  let blob = type === "image/webp" ? webp : await toBlob(type, q);
  while (blob && blob.size > maxBytes && q > 0.45) {
    q -= 0.1;
    blob = await toBlob(type, q);
  }
  if (!blob) throw new Error("Couldn't prepare the image. Try a different file.");
  return blob;
}
