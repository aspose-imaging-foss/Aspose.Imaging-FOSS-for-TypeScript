import assert from "node:assert/strict";
import test from "node:test";
import { probe } from "aspose-imaging-foss";

function expected(format, width = null, height = null, bitDepth = null, frameCount = null) {
  return { format, width, height, bitDepth, frameCount };
}

// Surround the view with unrelated bytes to catch offset and length mistakes.
function check(header, result) {
  const backing = Buffer.alloc(header.length + 32, 0xab);
  header.copy(backing, 7);
  const slice = backing.subarray(7, 7 + header.length);
  assert.deepEqual(probe(slice), result);
  assert.deepEqual(probe(new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength)), result);
}

function dib(size, width, height, depth) {
  const core = size === 12;
  const b = Buffer.alloc(core ? 26 : 30);
  b.write("BM");
  b.writeUInt32LE(size, 14);
  if (core) {
    b.writeUInt16LE(width, 18);
    b.writeUInt16LE(height, 20);
    b.writeUInt16LE(depth, 24);
  } else {
    b.writeInt32LE(width, 18);
    b.writeInt32LE(height, 22);
    b.writeUInt16LE(depth, 28);
  }
  return b;
}

test("BMP reads unsigned core fields and signed dimensions from later headers", () => {
  const core = dib(12, 65535, 513, 8);
  check(core, expected("BMP", 65535, 513, 8, 1));
  check(core.subarray(0, 25), expected("BMP"));
  for (const size of [16, 40, 52, 56, 64, 108, 124]) {
    const header = dib(size, 320, -240, 24);
    check(header, expected("BMP", 320, 240, 24, 1));
    check(header.subarray(0, 29), expected("BMP"));
  }
  check(dib(40, -1, -2147483648, 0), expected("BMP", null, null, null, 1));
});

test("ICO reports the directory count and the first entry", () => {
  const header = Buffer.from("0000010004000020000001002000", "hex");
  check(header, expected("ICO", 256, 32, 32, 4));
  check(header.subarray(0, 13), expected("ICO"));
  header[6] = 48;
  header[7] = header[12] = 0;
  check(header, expected("ICO", 48, 256, null, 4));
  header[4] = 0;
  check(header, expected("ICO"));
});

test("PSD reads big-endian dimensions and per-channel depth", () => {
  const header = Buffer.alloc(24);
  header.write("8BPS");
  header.writeUInt32BE(513, 14);
  header.writeUInt32BE(0x7fffffff, 18);
  header.writeUInt16BE(16, 22);
  check(header, expected("PSD", 0x7fffffff, 513, 16, 1));
  check(header.subarray(0, 23), expected("PSD"));
  header.writeUInt32BE(0x80000000, 18);
  header.writeUInt16BE(0, 22);
  check(header, expected("PSD", null, 513, null, 1));
});

test("EMF uses inclusive signed bounds and rejects overflowing extents", () => {
  const header = Buffer.alloc(44);
  header.writeUInt32LE(1);
  header.write(" EMF", 40);
  header.writeInt32LE(-12, 8);
  header.writeInt32LE(7, 12);
  header.writeInt32LE(3, 16);
  header.writeInt32LE(7, 20);
  check(header, expected("EMF", 16, 1, null, 1));
  header.writeInt32LE(-2147483648, 8);
  header.writeInt32LE(2147483647, 16);
  check(header, expected("EMF", null, 1, null, 1));
  check(header.subarray(0, 43), expected("UNKNOWN"));
});

test("placeable WMF converts signed bounds to integer pixels at 96 DPI", () => {
  const header = Buffer.from("9ac6cdd7000000000000000000000000", "hex");
  header.writeInt16LE(100, 6);
  header.writeInt16LE(-200, 10);
  header.writeInt16LE(101, 12);
  header.writeUInt16LE(1440, 14);
  check(header, expected("WMF", 20, 6, null, 1));
  check(header.subarray(0, 15), expected("WMF"));
  header.writeUInt16LE(0, 14);
  check(header, expected("WMF"));
  check(Buffer.from("01000900000300000000000000000000", "hex"), expected("WMF"));
});

test("formats awaiting a metadata handler preserve their detected format", () => {
  check(Buffer.from("ffd8ff", "hex"), expected("JPEG"));
  check(Buffer.alloc(0), expected("UNKNOWN"));
});
