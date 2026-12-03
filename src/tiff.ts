import { info, type ImageInfo } from "./image-info.js";
import type { Reads } from "./input.js";

function* firstValue(entry: Buffer, size: number, little: boolean): Reads<number | null> {
  const type = little ? entry.readUInt16LE(2) : entry.readUInt16BE(2);
  if (type !== 3 && type !== 4) return null;
  const count = little ? entry.readUInt32LE(4) : entry.readUInt32BE(4);
  if (count === 0) return null;
  const length = type === 3 ? 2 : 4;
  let value = entry.subarray(8);
  if (length * count > 4) {
    const offset = little ? value.readUInt32LE() : value.readUInt32BE();
    if (offset + length > size) return null;
    value = yield { offset, length };
  }
  if (length === 2) return little ? value.readUInt16LE() : value.readUInt16BE();
  return little ? value.readUInt32LE() : value.readUInt32BE();
}

export function* tiff(header: Buffer, size: number): Reads<ImageInfo> {
  const little = header[0] === 0x49;
  // A truncated first directory pointer is zero-padded by the reference.
  const pointer = Buffer.alloc(4);
  header.copy(pointer, 0, 4, 8);
  let offset = little ? pointer.readUInt32LE() : pointer.readUInt32BE();
  const visited = new Set<number>();
  let width: number | null = null;
  let height: number | null = null;
  let depth: number | null = null;
  while (offset !== 0 && offset + 2 <= size && visited.size < 65536 && !visited.has(offset)) {
    visited.add(offset);
    const directory = yield { offset, length: 2 };
    const count = little ? directory.readUInt16LE() : directory.readUInt16BE();
    const nextPointer = offset + 2 + count * 12;
    if (visited.size === 1) {
      const end = Math.min(nextPointer, size);
      for (let pos = offset + 2; pos + 12 <= end; pos += 12) {
        const entry = yield { offset: pos, length: 12 };
        switch (little ? entry.readUInt16LE() : entry.readUInt16BE()) {
          case 256: width = yield* firstValue(entry, size, little); break;
          case 257: height = yield* firstValue(entry, size, little); break;
          case 258: depth = yield* firstValue(entry, size, little); break;
        }
      }
    }
    if (nextPointer + 4 > size) break;
    const next = yield { offset: nextPointer, length: 4 };
    offset = little ? next.readUInt32LE() : next.readUInt32BE();
  }
  return info("TIFF", width, height, depth, visited.size);
}
