import { info, type ImageInfo } from "./image-info.js";

function firstValue(view: DataView, entry: number, littleEndian: boolean): number | null {
  const type = view.getUint16(entry + 2, littleEndian);
  if (type !== 3 && type !== 4) return null; // SHORT and LONG
  const count = view.getUint32(entry + 4, littleEndian);
  if (count === 0) return null;
  const size = type === 3 ? 2 : 4;
  const field = entry + 8;
  const offset = size * count <= 4 ? field : view.getUint32(field, littleEndian);
  if (offset + size > view.byteLength) return null;
  return size === 2 ? view.getUint16(offset, littleEndian) : view.getUint32(offset, littleEndian);
}

export function tiff(data: Uint8Array, view: DataView): ImageInfo {
  const littleEndian = data[0] === 0x49;
  let offset: number;
  if (data.length >= 8) {
    offset = view.getUint32(4, littleEndian);
  } else {
    // The reference zero-fills missing bytes in the first directory pointer.
    const pointer = new Uint8Array(4);
    pointer.set(data.subarray(4));
    offset = new DataView(pointer.buffer).getUint32(0, littleEndian);
  }

  const visited = new Set<number>();
  let width: number | null = null;
  let height: number | null = null;
  let depth: number | null = null;
  while (offset !== 0 && offset + 2 <= data.length && visited.size < 65536 && !visited.has(offset)) {
    visited.add(offset);
    const count = view.getUint16(offset, littleEndian);
    const nextPointer = offset + 2 + count * 12;
    if (visited.size === 1) {
      const end = Math.min(nextPointer, data.length);
      for (let entry = offset + 2; entry + 12 <= end; entry += 12) {
        switch (view.getUint16(entry, littleEndian)) {
          case 256: width = firstValue(view, entry, littleEndian); break;
          case 257: height = firstValue(view, entry, littleEndian); break;
          case 258: depth = firstValue(view, entry, littleEndian); break;
        }
      }
    }
    if (nextPointer + 4 > data.length) break;
    offset = view.getUint32(nextPointer, littleEndian);
  }
  return info("TIFF", width, height, depth, visited.size);
}
