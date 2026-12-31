export const UPSCALE_METHODS = ["none", "bicubic", "lanczos"] as const;
export type UpscaleMethod = (typeof UPSCALE_METHODS)[number];

/** Card scans are ~240 DPI at print size; common printers resolve 600. */
export const UPSCALE_DPI = 600;

const SHARPEN_AMOUNT = 0.4;

function bicubic(x: number): number {
  const a = Math.abs(x);
  if (a < 1) return 1.5 * a ** 3 - 2.5 * a ** 2 + 1;
  if (a < 2) return -0.5 * a ** 3 + 2.5 * a ** 2 - 4 * a + 2;
  return 0;
}

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (Math.abs(x) >= 3) return 0;
  const p = Math.PI * x;
  return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
}

/** Source pixels and weights behind each output pixel, along one axis. */
function axisWeights(from: number, to: number, method: Exclude<UpscaleMethod, "none">) {
  const kernel = method === "lanczos" ? lanczos : bicubic;
  const radius = method === "lanczos" ? 3 : 2;
  const taps = radius * 2;
  const indexes = new Int32Array(to * taps);
  const weights = new Float32Array(to * taps);
  for (let out = 0; out < to; out += 1) {
    const center = ((out + 0.5) * from) / to - 0.5;
    const first = Math.floor(center) - radius + 1;
    let sum = 0;
    for (let tap = 0; tap < taps; tap += 1) {
      const weight = kernel(center - (first + tap));
      indexes[out * taps + tap] = Math.min(from - 1, Math.max(0, first + tap));
      weights[out * taps + tap] = weight;
      sum += weight;
    }
    for (let tap = 0; tap < taps; tap += 1) weights[out * taps + tap]! /= sum;
  }
  return { taps, indexes, weights };
}

/** Enlarges opaque RGBA pixels. */
export function upscalePixels(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  outWidth: number,
  outHeight: number,
  method: Exclude<UpscaleMethod, "none">
): Uint8ClampedArray<ArrayBuffer> {
  const h = axisWeights(width, outWidth, method);
  const v = axisWeights(height, outHeight, method);

  const rows = new Float32Array(outWidth * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < outWidth; x += 1) {
      let r = 0, g = 0, b = 0;
      for (let k = x * h.taps, end = k + h.taps; k < end; k += 1) {
        const at = (y * width + h.indexes[k]!) * 4;
        const weight = h.weights[k]!;
        r += source[at]! * weight;
        g += source[at + 1]! * weight;
        b += source[at + 2]! * weight;
      }
      const to = (y * outWidth + x) * 3;
      rows[to] = r;
      rows[to + 1] = g;
      rows[to + 2] = b;
    }
  }

  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  for (let y = 0; y < outHeight; y += 1) {
    for (let x = 0; x < outWidth; x += 1) {
      let r = 0, g = 0, b = 0;
      for (let k = y * v.taps, end = k + v.taps; k < end; k += 1) {
        const at = (v.indexes[k]! * outWidth + x) * 3;
        const weight = v.weights[k]!;
        r += rows[at]! * weight;
        g += rows[at + 1]! * weight;
        b += rows[at + 2]! * weight;
      }
      const to = (y * outWidth + x) * 4;
      out[to] = r;
      out[to + 1] = g;
      out[to + 2] = b;
      out[to + 3] = 255;
    }
  }
  return method === "lanczos" ? sharpen(out, outWidth, outHeight, outWidth / width) : out;
}

/** Light unsharp mask, so enlarged text and outlines stay crisp on paper. */
function sharpen(
  pixels: Uint8ClampedArray<ArrayBuffer>,
  width: number,
  height: number,
  scale: number
): Uint8ClampedArray<ArrayBuffer> {
  const d = Math.max(1, Math.round(scale / 2));
  const out = new Uint8ClampedArray(pixels);
  for (let y = d; y < height - d; y += 1) {
    for (let x = d; x < width - d; x += 1) {
      const at = (y * width + x) * 4;
      for (let c = at; c < at + 3; c += 1) {
        const around =
          (pixels[c - d * 4]! + pixels[c + d * 4]! +
            pixels[c - d * width * 4]! + pixels[c + d * width * 4]!) / 4;
        out[c] = pixels[c]! + (pixels[c]! - around) * SHARPEN_AMOUNT;
      }
    }
  }
  return out;
}

/** Enlarged JPEG for one card, or the original when it is already big enough. */
export async function upscaleImageDataUrl(
  dataUrl: string,
  cardWidthMm: number,
  method: UpscaleMethod
): Promise<string> {
  if (method === "none") return dataUrl;
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  const outWidth = Math.round((cardWidthMm * UPSCALE_DPI) / 25.4);
  if (!width || !height || width >= outWidth) return dataUrl;
  const outHeight = Math.round((height * outWidth) / width);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  // Rounded scans have transparent corners; JPEG would print them black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0);
  const source = context.getImageData(0, 0, width, height).data;
  const pixels = upscalePixels(source, width, height, outWidth, outHeight, method);

  canvas.width = outWidth;
  canvas.height = outHeight;
  canvas.getContext("2d")!.putImageData(new ImageData(pixels, outWidth, outHeight), 0, 0);
  return canvas.toDataURL("image/jpeg", 0.93);
}
