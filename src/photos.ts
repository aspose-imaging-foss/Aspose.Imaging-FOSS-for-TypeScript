import { info, type ImageInfo } from "./image-info.js";
import type { Reads } from "./input.js";

function* pngFrames(size: number): Reads<number | null> {
  for (let pos = 33; pos + 8 <= size;) {
    const chunk = yield { offset: pos, length: 8 };
    const type = chunk.toString("latin1", 4);
    if (type === "IDAT") return 1;
    const length = chunk.readUInt32BE();
    const next = pos + 12 + length;
    if (next > size || type === "IEND") break;
    if (type === "acTL") {
      if (length !== 8) break;
      const frames = yield { offset: pos + 8, length: 4 };
      return frames.readUInt32BE();
    }
    pos = next;
  }
  return null;
}

export function* png(header: Buffer, size: number): Reads<ImageInfo> {
  if (header.length < 25 || header.readUInt32BE(8) !== 13 || header.toString("latin1", 12, 16) !== "IHDR") return info("PNG");
  return info("PNG", header.readUInt32BE(16), header.readUInt32BE(20), header[24], yield* pngFrames(size));
}

export function* jpeg(size: number): Reads<ImageInfo> {
  let pos = 2;
  while (pos < size) {
    let chunk = yield { offset: pos, length: Math.min(256, size - pos) };
    let i = chunk.indexOf(0xff);
    if (i < 0) {
      pos += chunk.length;
      continue;
    }
    // A run of marker fill bytes can span input windows.
    while (true) {
      while (i < chunk.length && chunk[i] === 0xff) i++;
      if (i < chunk.length) break;
      pos += chunk.length;
      if (pos === size) return info("JPEG");
      chunk = yield { offset: pos, length: Math.min(256, size - pos) };
      i = 0;
    }
    const marker = chunk.readUInt8(i);
    pos += i + 1;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
    if (pos + 2 > size || marker === 0xda) break;
    const segment = yield { offset: pos, length: Math.min(7, size - pos) };
    const length = segment.readUInt16BE();
    if (length < 2) break;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (segment.length < 7) break;
      return info("JPEG", segment.readUInt16BE(5), segment.readUInt16BE(3), segment[2], 1);
    }
    pos += length;
  }
  return info("JPEG");
}

function paletteBytes(flags: number): number {
  return (flags & 0x80) === 0 ? 0 : 6 << (flags & 7);
}

export function* gif(header: Buffer, size: number): Reads<ImageInfo> {
  if (size < 13) return info("GIF");
  let pos = 13 + paletteBytes(header.readUInt8(10));
  let frames = 0;
  while (pos < size) {
    const block = yield { offset: pos, length: Math.min(10, size - pos) };
    const tag = block[0];
    if (tag === 0x21) {
      pos += 2; // Extension introducer and label
    } else if (tag === 0x2c) {
      if (block.length < 10) break;
      frames++;
      pos += 11 + paletteBytes(block.readUInt8(9)); // Descriptor, local table and LZW code size
    } else {
      break;
    }
    while (pos < size) {
      const length = (yield { offset: pos++, length: 1 }).readUInt8();
      if (length === 0) break;
      pos += length;
    }
  }
  return info("GIF", header.readUInt16LE(6), header.readUInt16LE(8), null, frames);
}
