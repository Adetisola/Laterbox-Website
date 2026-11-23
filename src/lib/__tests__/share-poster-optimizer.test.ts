import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  OG_ABSOLUTE_MAX_BYTES,
  OG_TARGET_MAX_BYTES,
  computeOptimizedPosterDimensions,
  getOptimizedFallbackPoster,
  optimizePosterToOgJpeg,
} from "../share-poster-optimizer.ts";

test("computeOptimizedPosterDimensions scales large posters inside bounds without upscaling small ones", () => {
  assert.deepEqual(computeOptimizedPosterDimensions(2000, 3000), {
    width: 600,
    height: 900,
  });
  assert.deepEqual(computeOptimizedPosterDimensions(1920, 1080), {
    width: 720,
    height: 405,
  });
  assert.deepEqual(computeOptimizedPosterDimensions(400, 600), {
    width: 400,
    height: 600,
  });
  assert.equal(computeOptimizedPosterDimensions(null, 600), null);
});

test("optimizePosterToOgJpeg compresses oversized noisy PNG posters under 300 KB baseline JPEG", async () => {
  const width = 1200;
  const height = 1800;
  const channels = 4;
  const raw = Buffer.alloc(width * height * channels);
  let seed = 1337;
  for (let i = 0; i < raw.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    raw[i] = seed & 0xff;
    raw[i + 1] = (seed >>> 8) & 0xff;
    raw[i + 2] = (seed >>> 16) & 0xff;
    raw[i + 3] = 220;
  }

  const hugePng = await sharp(raw, { raw: { width, height, channels } })
    .png({ compressionLevel: 0 })
    .toBuffer();
  assert.ok(hugePng.byteLength > 1_000_000, `expected >1MB synthetic PNG, got ${hugePng.byteLength}`);

  const optimized = await optimizePosterToOgJpeg(hugePng);
  assert.equal(optimized.contentType, "image/jpeg");
  assert.ok(
    optimized.buffer.byteLength <= OG_TARGET_MAX_BYTES,
    `expected <= ${OG_TARGET_MAX_BYTES} bytes, got ${optimized.buffer.byteLength}`
  );
  assert.ok(optimized.buffer.byteLength < OG_ABSOLUTE_MAX_BYTES);
  assert.ok(optimized.width <= 720);
  assert.ok(optimized.height <= 900);

  const meta = await sharp(optimized.buffer).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.isProgressive, false);
  assert.equal(meta.hasAlpha, false);
});

test("optimizePosterToOgJpeg converts WebP images into WhatsApp-compatible JPEG", async () => {
  const webp = await sharp({
    create: {
      width: 1000,
      height: 1500,
      channels: 3,
      background: { r: 229, g: 9, b: 20 },
    },
  })
    .webp({ quality: 90 })
    .toBuffer();

  const optimized = await optimizePosterToOgJpeg(webp);
  assert.equal(optimized.contentType, "image/jpeg");
  assert.ok(optimized.buffer.byteLength <= OG_TARGET_MAX_BYTES);
  assert.equal(optimized.width, 600);
  assert.equal(optimized.height, 900);
});

test("getOptimizedFallbackPoster serves a compressed <=180 KB JPEG fallback", async () => {
  const fallback = await getOptimizedFallbackPoster();
  assert.equal(fallback.contentType, "image/jpeg");
  assert.ok(
    fallback.buffer.byteLength > 1000 && fallback.buffer.byteLength <= 180 * 1024,
    `expected compressed fallback <= 180 KB, got ${fallback.buffer.byteLength}`
  );
  const meta = await sharp(fallback.buffer).metadata();
  assert.equal(meta.format, "jpeg");
});
