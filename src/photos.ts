import { matches } from "./format.js";
import { info, type ImageInfo } from "./image-info.js";

function pngFrames(data: Uint8Array, view: DataView): number | null {
  // Start after the signature, IHDR payload and its CRC.
  for (let pos = 33; pos + 8 <= data.length;) {
    if (matches(data, pos + 4, "IDAT")) return 1;
    const size = view.getUint32(pos);
    const next = pos + 12 + size;
    if (next > data.length || matches(data, pos + 4, "IEND")) break;
    if (matches(data, pos + 4, "acTL")) return size === 8 ? view.getUint32(pos + 8) : null;
    pos = next;
  }
  return null;
}

export function png(data: Uint8Array, view: DataView): ImageInfo {
  if (data.length < 25 || view.getUint32(8) !== 13 || !matches(data, 12, "IHDR")) return info("PNG");
  return info("PNG", view.getUint32(16), view.getUint32(20), view.getUint8(24), pngFrames(data, view));
}

export function jpeg(data: Uint8Array, view: DataView): ImageInfo {
  let pos = 2;
  while (pos < data.length) {
    pos = data.indexOf(0xff, pos);
    if (pos < 0) break;
    while (data[pos] === 0xff) pos++;
    if (pos === data.length) break;
    const marker = view.getUint8(pos++);
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
    if (pos + 2 > data.length) break;
    const size = view.getUint16(pos);
    if (size < 2 || marker === 0xda) break;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (pos + 7 > data.length) break;
      return info("JPEG", view.getUint16(pos + 5), view.getUint16(pos + 3), view.getUint8(pos + 2), 1);
    }
    pos += size; // The segment length includes the two length bytes.
  }
  return info("JPEG");
}

function paletteBytes(flags: number): number {
  return (flags & 0x80) === 0 ? 0 : 6 << (flags & 7);
}

export function gif(view: DataView): ImageInfo {
  if (view.byteLength < 13) return info("GIF");
  let pos = 13 + paletteBytes(view.getUint8(10));
  let frames = 0;
  while (pos < view.byteLength) {
    const tag = view.getUint8(pos++);
    if (tag === 0x21) {
      pos++; // Extension label.
    } else if (tag === 0x2c) {
      if (pos + 9 > view.byteLength) break;
      frames++; // A complete descriptor counts even when its image data is truncated.
      pos += 9 + paletteBytes(view.getUint8(pos + 8)) + 1; // Includes the LZW code size.
    } else {
      break;
    }
    while (pos < view.byteLength) {
      const size = view.getUint8(pos++);
      if (size === 0) break;
      pos += size;
    }
  }
  return info("GIF", view.getUint16(6, true), view.getUint16(8, true), null, frames);
}
