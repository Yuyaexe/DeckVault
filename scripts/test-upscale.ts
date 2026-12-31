import assert from "node:assert/strict";
import test from "node:test";
import { upscalePixels } from "@/lib/proxy-print/upscale";

function image(width: number, height: number, gray: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) data.set([gray(x, y), 40, 200, 255], (y * width + x) * 4);
  return data;
}

for (const method of ["bicubic", "lanczos"] as const) {
  test(`${method} keeps flat colors, size and orientation`, () => {
    const flat = upscalePixels(image(6, 8, () => 120), 6, 8, 15, 20, method);
    assert.equal(flat.length, 15 * 20 * 4);
    for (let i = 0; i < flat.length; i += 4) assert.deepEqual([...flat.slice(i, i + 4)], [120, 40, 200, 255]);

    // Dark left half, bright right half.
    const split = upscalePixels(image(10, 10, (x) => (x < 5 ? 0 : 255)), 10, 10, 25, 25, method);
    const row = Array.from({ length: 25 }, (_, x) => split[(12 * 25 + x) * 4]!);
    assert.ok(row[2]! < 20 && row[22]! > 235);
    assert.ok(row[12]! > 80 && row[12]! < 175);
  });
}
