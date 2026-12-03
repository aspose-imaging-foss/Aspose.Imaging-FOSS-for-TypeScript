import { info, type ImageInfo } from "./image-info.js";
import type { Reads } from "./input.js";

function* chunk(pos: number) {
  const data: Buffer = yield { offset: pos, length: 8 };
  const size = data.readUInt32BE(4);
  const payload = pos + 8;
  return { type: data.toString("latin1", 0, 4), size, payload, next: payload + size + size % 2 };
}

function* dimensions(start: number, end: number, length: number): Reads<[number | null, number | null]> {
  for (let pos = start; pos + 8 <= Math.min(end, length);) {
    const part = yield* chunk(pos);
    if (part.type === "INFO" && part.size >= 4 && part.payload + 4 <= length) {
      const data = yield { offset: part.payload, length: 4 };
      return [data.readUInt16BE() || null, data.readUInt16BE(2) || null];
    }
    if (part.size === 0) break;
    pos = part.next;
  }
  return [null, null];
}

export function* djvu(header: Buffer, length: number): Reads<ImageInfo> {
  if (length < 16) return info("DJVU");
  const end = 12 + header.readUInt32BE(8);
  const type = header.toString("latin1", 12, 16);
  if (type === "DJVU") {
    const [width, height] = yield* dimensions(16, end, length);
    return info("DJVU", width, height, null, 1);
  }
  if (type !== "DJVM") return info("DJVU");

  let bundled = false;
  let pages = 0;
  let width: number | null = null;
  let height: number | null = null;
  for (let pos = 16; pos + 8 <= Math.min(end, length);) {
    const part = yield* chunk(pos);
    if (part.type === "DIRM") {
      bundled = part.size >= 1 && part.payload < length &&
        ((yield { offset: part.payload, length: 1 }).readUInt8() & 0x80) !== 0;
    } else if (part.type === "FORM" && part.payload + 4 <= length) {
      const subType = yield { offset: part.payload, length: 4 };
      if (subType.toString("latin1") === "DJVU") {
        pages++;
        if (width === null) [width, height] = yield* dimensions(part.payload + 4, part.payload + part.size, length);
      }
    }
    if (part.size === 0) break;
    pos = part.next;
  }
  return info("DJVU", width, height, null, bundled && end <= length ? pages : null);
}
