import type { Reads } from "./input.js";
import { info, type ImageInfo } from "./image-info.js";

interface Box {
  type: string;
  start: number; // First byte of the payload
  end: number;
}

function* boxAt(pos: number, end: number): Reads<Box | undefined> {
  if (pos + 8 > end) return;
  const header = yield { offset: pos, length: 8 };
  const size = header.readUInt32BE();
  const type = header.toString("latin1", 4);
  let start = pos + 8;
  let boxEnd = end;
  if (size === 1) {
    if (pos + 16 > end) return;
    const extended = (yield { offset: start, length: 8 }).readBigUInt64BE();
    if (extended < 16n) return;
    start += 8;
    if (extended < BigInt(end - pos)) boxEnd = pos + Number(extended);
  } else if (size !== 0) {
    if (size < 8) return;
    boxEnd = Math.min(pos + size, end);
  }
  return { type, start, end: boxEnd };
}

function* firstBox(start: number, end: number, type: string): Reads<Box | undefined> {
  for (let pos = start; pos < end;) {
    const box = yield* boxAt(pos, end);
    if (!box || box.type === type) return box;
    pos = box.end;
  }
}

function* primaryId(box: Box): Reads<number | undefined> {
  const length = box.end - box.start;
  if (length < 6 || length > 64) return;
  const data = yield { offset: box.start, length };
  if (data[0] === 0) return data.readUInt16BE(4);
  if (length >= 8) return data.readUInt32BE(4);
}

interface Size { width: number; height: number }

function* associatedSize(box: Box, primary: number, sizes: Map<number, Size>): Reads<Size | undefined> {
  const length = box.end - box.start;
  if (length < 8 || length > 1024 * 1024) return;
  const data = yield { offset: box.start, length };
  const view = new DataView(data.buffer, data.byteOffset, length);
  const wideIds = view.getUint8(0) !== 0;
  const wideIndices = (view.getUint8(3) & 1) !== 0;
  const entries = view.getUint32(4);
  let pos = 8;
  for (let i = 0; i < entries; i++) {
    const idBytes = wideIds ? 4 : 2;
    if (pos + idBytes + 1 > length) return;
    const id = wideIds ? view.getUint32(pos) : view.getUint16(pos);
    pos += idBytes;
    const count = view.getUint8(pos++);
    const next = pos + count * (wideIndices ? 2 : 1);
    if (next > length) return;
    if (id === primary) {
      for (; pos < next; pos += wideIndices ? 2 : 1) {
        const index = wideIndices ? view.getUint16(pos) & 0x7fff : view.getUint8(pos) & 0x7f;
        const size = sizes.get(index);
        if (size) return size;
      }
      return;
    }
    pos = next;
  }
}

export function* heif(format: "AVIF" | "HEIC", size: number): Reads<ImageInfo> {
  const meta = yield* firstBox(0, size, "meta");
  if (!meta) return info(format);
  const children = meta.start + 4; // FullBox version and flags
  const iprp = yield* firstBox(children, meta.end, "iprp");
  if (!iprp) return info(format);
  const ipco = yield* firstBox(iprp.start, iprp.end, "ipco");
  if (!ipco) return info(format);

  const sizes = new Map<number, Size>();
  let index = 0;
  let largest: Size | undefined;
  let largestArea = 0n;
  for (let pos = ipco.start; pos < ipco.end && index < 0x7fff;) {
    const property = yield* boxAt(pos, ipco.end);
    if (!property) break;
    index++;
    pos = property.end;
    const length = property.end - property.start;
    if (property.type !== "ispe" || length < 12 || length > 64) continue;
    const extent = yield { offset: property.start + 4, length: 8 };
    const width = extent.readUInt32BE();
    const height = extent.readUInt32BE(4);
    const size = { width, height };
    sizes.set(index, size);
    // Two uint32 dimensions can have a product beyond Number's exact integer range.
    const area = BigInt(width) * BigInt(height);
    if (area >= largestArea) {
      largestArea = area;
      largest = size;
    }
  }
  if (!largest) return info(format);

  const pitm = yield* firstBox(children, meta.end, "pitm");
  const primary = pitm && (yield* primaryId(pitm));
  if (primary !== undefined) {
    for (let pos = iprp.start; pos < iprp.end;) {
      const box = yield* boxAt(pos, iprp.end);
      if (!box) break;
      pos = box.end;
      if (box.type !== "ipma") continue;
      const size = yield* associatedSize(box, primary, sizes);
      if (size) return info(format, size.width, size.height);
    }
  }
  return info(format, largest.width, largest.height);
}
