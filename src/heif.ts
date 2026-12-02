import { info, type ImageInfo } from "./image-info.js";

interface Box {
  type: string;
  start: number; // First byte of the payload
  end: number;
}

function* boxes(view: DataView, start: number, end: number): Generator<Box> {
  for (let pos = start; pos + 8 <= end;) {
    const size = view.getUint32(pos);
    const type = String.fromCharCode(view.getUint8(pos + 4), view.getUint8(pos + 5),
      view.getUint8(pos + 6), view.getUint8(pos + 7));
    let payload = pos + 8;
    let boxEnd = end;
    if (size === 1) {
      if (pos + 16 > end) return;
      const extended = view.getBigUint64(payload);
      if (extended < 16n) return;
      payload += 8;
      if (extended < BigInt(end - pos)) boxEnd = pos + Number(extended);
    } else if (size !== 0) {
      if (size < 8) return;
      boxEnd = Math.min(pos + size, end);
    }
    yield { type, start: payload, end: boxEnd };
    pos = boxEnd;
  }
}

function firstBox(view: DataView, start: number, end: number, type: string): Box | undefined {
  for (const box of boxes(view, start, end)) {
    if (box.type === type) return box;
  }
}

function primaryId(view: DataView, box: Box): number | undefined {
  const length = box.end - box.start;
  if (length < 6 || length > 64) return;
  if (view.getUint8(box.start) === 0) return view.getUint16(box.start + 4);
  if (length >= 8) return view.getUint32(box.start + 4);
}

interface Size { width: number; height: number }

function associatedSize(view: DataView, box: Box, primary: number, sizes: Map<number, Size>): Size | undefined {
  const length = box.end - box.start;
  if (length < 8 || length > 1024 * 1024) return;
  const wideIds = view.getUint8(box.start) !== 0;
  const wideIndices = (view.getUint8(box.start + 3) & 1) !== 0;
  const entries = view.getUint32(box.start + 4);
  let pos = box.start + 8;
  for (let i = 0; i < entries; i++) {
    const idBytes = wideIds ? 4 : 2;
    if (pos + idBytes + 1 > box.end) return;
    const id = wideIds ? view.getUint32(pos) : view.getUint16(pos);
    pos += idBytes;
    const count = view.getUint8(pos++);
    const next = pos + count * (wideIndices ? 2 : 1);
    if (next > box.end) return;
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

export function heif(format: "AVIF" | "HEIC", view: DataView): ImageInfo {
  const meta = firstBox(view, 0, view.byteLength, "meta");
  if (!meta) return info(format);
  const children = meta.start + 4; // FullBox version and flags
  const iprp = firstBox(view, children, meta.end, "iprp");
  if (!iprp) return info(format);
  const ipco = firstBox(view, iprp.start, iprp.end, "ipco");
  if (!ipco) return info(format);

  const sizes = new Map<number, Size>();
  let index = 0;
  let largest: Size | undefined;
  let largestArea = 0n;
  for (const property of boxes(view, ipco.start, ipco.end)) {
    if (++index > 0x7fff) break;
    const length = property.end - property.start;
    if (property.type !== "ispe" || length < 12 || length > 64) continue;
    const width = view.getUint32(property.start + 4);
    const height = view.getUint32(property.start + 8);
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

  const pitm = firstBox(view, children, meta.end, "pitm");
  const primary = pitm && primaryId(view, pitm);
  if (primary !== undefined) {
    for (const box of boxes(view, iprp.start, iprp.end)) {
      if (box.type !== "ipma") continue;
      const size = associatedSize(view, box, primary, sizes);
      if (size) return info(format, size.width, size.height);
    }
  }
  return info(format, largest.width, largest.height);
}
