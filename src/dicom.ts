import { info, type ImageInfo } from "./image-info.js";

const implicitLittleEndian = "1.2.840.10008.1.2";
const explicitBigEndian = "1.2.840.10008.1.2.2";
const longFormVRs = new Set(["OB", "OW", "OF", "OD", "OL", "SQ", "UC", "UR", "UT", "UN"]);

function elementValue(view: DataView, tag: number, implicit: boolean, littleEndian: boolean) {
  if (tag + 8 > view.byteLength) return null;
  let start = tag + 8;
  let length: number;
  if (implicit) {
    length = view.getUint32(tag + 4, littleEndian);
  } else {
    const vr = String.fromCharCode(view.getUint8(tag + 4), view.getUint8(tag + 5));
    if (longFormVRs.has(vr)) {
      start = tag + 12;
      if (start > view.byteLength) return null;
      length = view.getUint32(tag + 8, littleEndian);
    } else {
      length = view.getUint16(tag + 6, littleEndian);
    }
  }
  const end = start + length;
  if (length === 0xffffffff || end > view.byteLength) return null;
  return { start, length, end };
}

export function dicom(data: Uint8Array, view: DataView): ImageInfo {
  let pos = 132;
  let syntax = "";
  // File Meta Information always uses Explicit VR Little Endian.
  while (pos + 4 <= data.length && view.getUint16(pos, true) === 0x0002) {
    const value = elementValue(view, pos, false, true);
    if (value === null) return info("DICOM");
    if (view.getUint16(pos + 2, true) === 0x0010) {
      if (value.length > 64) return info("DICOM");
      syntax = String.fromCharCode(...data.subarray(value.start, value.end)).replace(/[\x00 ]+$/u, "");
    }
    pos = value.end;
  }

  const implicit = syntax === implicitLittleEndian;
  const littleEndian = syntax !== explicitBigEndian;
  let rows: number | null = null;
  let columns: number | null = null;
  let bitsAllocated: number | null = null;
  for (let count = 0; count < 100_000 && pos + 4 <= data.length; count++) {
    const group = view.getUint16(pos, littleEndian);
    const element = view.getUint16(pos + 2, littleEndian);
    if (group === 0x7fe0 && element === 0x0010) break; // Pixel Data

    const value = elementValue(view, pos, implicit, littleEndian);
    if (value === null) break;
    if (group === 0x0028 && value.length === 2) {
      switch (element) {
        case 0x0010: rows = view.getUint16(value.start, littleEndian); break;
        case 0x0011: columns = view.getUint16(value.start, littleEndian); break;
        case 0x0100: bitsAllocated = view.getUint16(value.start, littleEndian); break;
      }
      if (rows !== null && columns !== null && bitsAllocated !== null) break;
    }
    pos = value.end;
  }
  return info("DICOM", columns, rows, bitsAllocated);
}
