import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export const OG_TARGET_MAX_BYTES = 280 * 1024;
export const OG_ABSOLUTE_MAX_BYTES = 300 * 1024;
export const MAX_UPSTREAM_POSTER_BYTES = 10 * 1024 * 1024;

export const OG_PRIMARY_MAX_WIDTH = 720;
export const OG_PRIMARY_MAX_HEIGHT = 900;

const ENCODE_STEPS: ReadonlyArray<{
  maxWidth: number;
  maxHeight: number;
  qualities: readonly number[];
}> = [
  {
    maxWidth: OG_PRIMARY_MAX_WIDTH,
    maxHeight: OG_PRIMARY_MAX_HEIGHT,
    qualities: [82, 74, 65, 55, 45, 36],
  },
  {
    maxWidth: 540,
    maxHeight: 720,
    qualities: [72, 60, 48, 38],
  },
  {
    maxWidth: 420,
    maxHeight: 560,
    qualities: [65, 50, 36],
  },
  {
    maxWidth: 320,
    maxHeight: 420,
    qualities: [55, 42, 30],
  },
  {
    maxWidth: 240,
    maxHeight: 320,
    qualities: [50, 35, 25],
  },
];

const FALLBACK_BG = { r: 20, g: 20, b: 20 } as const;
const MAX_INPUT_PIXELS = 25_000_000;

export interface OptimizedOgPoster {
  buffer: Buffer;
  contentType: "image/jpeg";
  width: number;
  height: number;
}

export function computeOptimizedPosterDimensions(
  width: number | null | undefined,
  height: number | null | undefined,
  maxWidth = OG_PRIMARY_MAX_WIDTH,
  maxHeight = OG_PRIMARY_MAX_HEIGHT
): { width: number; height: number } | null {
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }

  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function optimizePosterToOgJpeg(
  input: Uint8Array | Buffer,
  targetMaxBytes = OG_TARGET_MAX_BYTES
): Promise<OptimizedOgPoster> {
  if (input.byteLength === 0) {
    throw new Error("Cannot optimize an empty poster buffer");
  }

  // Decode, auto-orient, flatten, and downscale to the largest OG tier once,
  // enforcing limitInputPixels to guard against decompression bombs.
  const baseTier = await sharp(input, {
    failOn: "none",
    animated: false,
    limitInputPixels: MAX_INPUT_PIXELS,
  })
    .rotate()
    .flatten({ background: FALLBACK_BG })
    .resize({
      width: OG_PRIMARY_MAX_WIDTH,
      height: OG_PRIMARY_MAX_HEIGHT,
      fit: "inside",
      withoutEnlargement: true,
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let lastResult: OptimizedOgPoster | null = null;

  for (let stepIdx = 0; stepIdx < ENCODE_STEPS.length; stepIdx += 1) {
    const step = ENCODE_STEPS[stepIdx];
    const tierPixels =
      stepIdx === 0
        ? baseTier
        : await sharp(baseTier.data, {
            raw: {
              width: baseTier.info.width,
              height: baseTier.info.height,
              channels: baseTier.info.channels,
            },
          })
            .resize({
              width: step.maxWidth,
              height: step.maxHeight,
              fit: "inside",
              withoutEnlargement: true,
            })
            .raw()
            .toBuffer({ resolveWithObject: true });

    for (const quality of step.qualities) {
      const { data, info } = await sharp(tierPixels.data, {
        raw: {
          width: tierPixels.info.width,
          height: tierPixels.info.height,
          channels: tierPixels.info.channels,
        },
      })
        .jpeg({
          quality,
          progressive: false,
          trellisQuantisation: true,
          overshootDeringing: true,
          optimiseScans: false,
          quantisationTable: 3,
        })
        .toBuffer({ resolveWithObject: true });

      const result: OptimizedOgPoster = {
        buffer: data,
        contentType: "image/jpeg",
        width: info.width,
        height: info.height,
      };
      lastResult = result;

      if (data.byteLength <= targetMaxBytes) {
        return result;
      }
    }
  }

  if (lastResult) {
    return lastResult;
  }

  throw new Error("Poster optimization produced no output");
}

let cachedFallbackPosterPromise: Promise<OptimizedOgPoster> | null = null;

async function buildFallbackPoster(): Promise<OptimizedOgPoster> {
  const screenshotPath = path.resolve(
    process.cwd(),
    "public/screenshots/Laterbox_inbox_v2.png"
  );
  try {
    const rawFallback = await fs.readFile(screenshotPath);
    return await optimizePosterToOgJpeg(rawFallback, Math.min(OG_TARGET_MAX_BYTES, 180 * 1024));
  } catch {
    const { data, info } = await sharp({
      create: {
        width: 600,
        height: 400,
        channels: 3,
        background: FALLBACK_BG,
      },
    })
      .jpeg({ quality: 80, progressive: false })
      .toBuffer({ resolveWithObject: true });
    return {
      buffer: data,
      contentType: "image/jpeg",
      width: info.width,
      height: info.height,
    };
  }
}

export function getOptimizedFallbackPoster(): Promise<OptimizedOgPoster> {
  if (!cachedFallbackPosterPromise) {
    cachedFallbackPosterPromise = buildFallbackPoster().catch((err) => {
      cachedFallbackPosterPromise = null;
      throw err;
    });
  }
  return cachedFallbackPosterPromise;
}
