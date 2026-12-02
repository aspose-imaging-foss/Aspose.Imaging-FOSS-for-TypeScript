import { detectFormat, type ImageFormat } from "./format.js";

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

function info(
  format: ImageFormat,
  width: number | null = null,
  height: number | null = null,
  bitDepth: number | null = null,
  frameCount: number | null = null,
): ImageInfo {
  return { format, width: positive(width), height: positive(height), bitDepth: positive(bitDepth), frameCount };
}

/** Probe the supplied Uint8Array or Buffer from its first byte. */
export function probe(data: Uint8Array): ImageInfo {
  const format = detectFormat(data);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  switch (format) {
    case "BMP": {
      if (view.getUint32(14, true) === 12) {
        if (view.byteLength < 26) break;
        return info(format, view.getUint16(18, true), view.getUint16(20, true), view.getUint16(24, true), 1);
      }
      if (view.byteLength < 30) break;
      const height = Math.abs(view.getInt32(22, true)); // Top-down DIBs store a negative height.
      return info(format, view.getInt32(18, true), height, view.getUint16(28, true), 1);
    }
    case "ICO": {
      if (view.byteLength < 14) break;
      const count = view.getUint16(4, true);
      if (count === 0) break;
      return info(format, view.getUint8(6) || 256, view.getUint8(7) || 256, view.getUint16(12, true), count);
    }
    case "PSD": {
      if (view.byteLength < 24) break;
      return info(format, view.getUint32(18), view.getUint32(14), view.getUint16(22), 1);
    }
    case "EMF": {
      // Detection already requires 44 bytes. Both endpoints of rclBounds are included.
      const width = view.getInt32(16, true) - view.getInt32(8, true) + 1;
      const height = view.getInt32(20, true) - view.getInt32(12, true) + 1;
      return info(format, width, height, null, 1);
    }
    case "WMF": {
      if (view.byteLength < 16 || view.getUint32(0) !== 0x9ac6cdd7) break;
      const unitsPerInch = view.getUint16(14, true);
      if (unitsPerInch === 0) break;
      const width = Math.abs(view.getInt16(10, true) - view.getInt16(6, true));
      const height = Math.abs(view.getInt16(12, true) - view.getInt16(8, true));
      return info(format, Math.floor(width * 96 / unitsPerInch), Math.floor(height * 96 / unitsPerInch), null, 1);
    }
  }
  return info(format);
}
