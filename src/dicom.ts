import { info, type ImageInfo } from "./image-info.js";

import type { Reads } from "./input.js";

const implicitLittleEndian = "1.2.840.10008.1.2";
const explicitBigEndian = "1.2.840.10008.1.2.2";
const longFormVRs = new Set(["OB", "OW", "OF", "OD", "OL", "SQ", "UC", "UR", "UT", "UN"]);

function elementValue(header: Buffer, pos: number, size: number, implicit: boolean, little: boolean) {
  if (header.length < 8) return null;
  let start = pos + 8;
  let length: number;
  if (implicit) {
    length = header.readUInt32LE(4);
  } else if (longFormVRs.has(header.toString("latin1", 4, 6))) {
    if (header.length < 12) return null;
    start += 4;
    length = little ? header.readUInt32LE(8) : header.readUInt32BE(8);
  } else {
    length = little ? header.readUInt16LE(6) : header.readUInt16BE(6);
  }
  const end = start + length;
  if (length === 0xffffffff || end > size) return null;
  return { start, length, end };
}

export function* dicom(size: number): Reads<ImageInfo> {
  let pos = 132;
  let syntax = "";
  // File Meta Information always uses Explicit VR Little Endian.
  while (pos + 4 <= size) {
    const header = yield { offset: pos, length: Math.min(12, size - pos) };
    if (header.readUInt16LE() !== 0x0002) break;
    const value = elementValue(header, pos, size, false, true);
    if (!value) return info("DICOM");
    if (header.readUInt16LE(2) === 0x0010) {
      if (value.length > 64) return info("DICOM");
      const uid = yield { offset: value.start, length: value.length };
      syntax = uid.toString("latin1").replace(/[\x00 ]+$/u, "");
    }
    pos = value.end;
  }

  const implicit = syntax === implicitLittleEndian;
  const littleEndian = syntax !== explicitBigEndian;
  let rows: number | null = null;
  let columns: number | null = null;
  let bitsAllocated: number | null = null;
  for (let count = 0; count < 100_000 && pos + 4 <= size; count++) {
    const header = yield { offset: pos, length: Math.min(12, size - pos) };
    const group = littleEndian ? header.readUInt16LE() : header.readUInt16BE();
    const element = littleEndian ? header.readUInt16LE(2) : header.readUInt16BE(2);
    if (group === 0x7fe0 && element === 0x0010) break; // Pixel Data

    const value = elementValue(header, pos, size, implicit, littleEndian);
    if (value === null) break;
    if (group === 0x0028 && value.length === 2) {
      const bytes = yield { offset: value.start, length: 2 };
      const number = littleEndian ? bytes.readUInt16LE() : bytes.readUInt16BE();
      switch (element) {
        case 0x0010: rows = number; break;
        case 0x0011: columns = number; break;
        case 0x0100: bitsAllocated = number; break;
      }
      if (rows !== null && columns !== null && bitsAllocated !== null) break;
    }
    pos = value.end;
  }
  return info("DICOM", columns, rows, bitsAllocated);
}
