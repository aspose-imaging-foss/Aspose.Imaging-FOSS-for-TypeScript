import { matches } from "./format.js";
import { info, type ImageInfo } from "./image-info.js";

// Each IFF header carries a big-endian payload size. An odd payload has one pad byte.
function* chunks(view: DataView, start: number, end: number) {
  const limit = Math.min(end, view.byteLength);
  for (let header = start; header + 8 <= limit;) {
    const size = view.getUint32(header + 4);
    const payload = header + 8;
    yield { header, payload, size };
    if (size === 0) break;
    header = payload + size + size % 2;
  }
}

function dimensions(data: Uint8Array, view: DataView, start: number, end: number): [number | null, number | null] {
  for (const { header, payload, size } of chunks(view, start, end)) {
    if (matches(data, header, "INFO") && size >= 4 && payload + 4 <= data.length) {
      return [view.getUint16(payload) || null, view.getUint16(payload + 2) || null];
    }
  }
  return [null, null];
}

export function djvu(data: Uint8Array, view: DataView): ImageInfo {
  if (data.length < 16) return info("DJVU");
  const end = 12 + view.getUint32(8);
  if (matches(data, 12, "DJVU")) {
    const [width, height] = dimensions(data, view, 16, end);
    return info("DJVU", width, height, null, 1);
  }
  if (!matches(data, 12, "DJVM")) return info("DJVU");

  let bundled = false;
  let pages = 0;
  let width: number | null = null;
  let height: number | null = null;
  for (const { header, payload, size } of chunks(view, 16, end)) {
    if (matches(data, header, "DIRM")) {
      bundled = size >= 1 && payload < data.length && (view.getUint8(payload) & 0x80) !== 0;
    } else if (matches(data, header, "FORM") && matches(data, payload, "DJVU")) {
      pages++;
      if (width === null) [width, height] = dimensions(data, view, payload + 4, payload + size);
    }
  }
  return info("DJVU", width, height, null, bundled && end <= data.length ? pages : null);
}
