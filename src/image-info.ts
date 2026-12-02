import type { ImageFormat } from "./format.js";

/** Header metadata. Unavailable numeric fields are null. */
export interface ImageInfo {
  readonly format: ImageFormat;
  readonly width: number | null;
  readonly height: number | null;
  readonly bitDepth: number | null;
  readonly frameCount: number | null;
}

function positive(value: number | null): number | null {
  return value !== null && value > 0 && value <= 0x7fffffff ? value : null;
}

export function info(
  format: ImageFormat,
  width: number | null = null,
  height: number | null = null,
  bitDepth: number | null = null,
  frameCount: number | null = null,
): ImageInfo {
  return { format, width: positive(width), height: positive(height), bitDepth: positive(bitDepth), frameCount: positive(frameCount) };
}
