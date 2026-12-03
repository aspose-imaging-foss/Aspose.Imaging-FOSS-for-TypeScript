import type { Reads } from "./input.js";
import { matches } from "./format.js";
import { info, type ImageInfo } from "./image-info.js";

function* animationFrames(total: number, view: DataView): Reads<number | null> {
  const end = 8 + view.getUint32(4, true);
  const headerSize = view.getUint32(16, true);
  let pos = 20 + headerSize + (headerSize % 2);
  if (headerSize < 10 || pos > end || end > total) return null;

  let hasAnimationHeader = false;
  let frames = 0;
  while (pos < end) {
    if (end - pos < 8) return null;
    const chunk = yield { offset: pos, length: 8 };
    const size = chunk.readUInt32LE(4);
    const next = pos + 8 + size + (size % 2);
    if (next > end) return null;
    if (matches(chunk, 0, "ANIM")) {
      if (hasAnimationHeader || size !== 6) return null;
      hasAnimationHeader = true;
    } else if (matches(chunk, 0, "ANMF")) {
      if (!hasAnimationHeader || size < 24) return null;
      frames++;
    }
    pos = next;
  }
  return frames;
}

function uint24LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true) + view.getUint8(offset + 2) * 0x10000;
}

export function* webp(data: Buffer, total: number): Reads<ImageInfo> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (matches(data, 12, "VP8 ") && data.length >= 30 && matches(data, 23, "\x9d\x01\x2a")) {
    return info("WEBP", view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff, null, 1);
  }
  if (matches(data, 12, "VP8L") && data.length >= 25 && data[20] === 0x2f) {
    const packed = view.getUint32(21, true);
    return info("WEBP", 1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff), null, 1);
  }
  if (matches(data, 12, "VP8X") && data.length >= 30) {
    const frames = (view.getUint8(20) & 2) !== 0 ? yield* animationFrames(total, view) : 1;
    return info("WEBP", 1 + uint24LE(view, 24), 1 + uint24LE(view, 27), null, frames);
  }
  return info("WEBP");
}
