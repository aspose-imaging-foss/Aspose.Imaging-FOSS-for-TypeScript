import test from "node:test";
import { check, expected } from "./check-probe.mjs";

// Three first-page tags, a second directory with a different width, and an external depth array.
function twoPageTiff(little) {
  const bytes = Buffer.alloc(74);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = (pos, value) => view.setUint16(pos, value, little);
  const u32 = (pos, value) => view.setUint32(pos, value, little);
  function entry(pos, tag, type, count) {
    u16(pos, tag);
    u16(pos + 2, type);
    u32(pos + 4, count);
  }
  bytes.write(little ? "II" : "MM");
  u16(2, 42);
  u32(4, 8);
  u16(8, 3);
  entry(10, 256, 4, 1);
  u32(18, 100000);
  entry(22, 257, 3, 2);
  u16(30, 512);
  u16(32, 123);
  entry(34, 258, 3, 3);
  u32(42, 68);
  u32(46, 50);
  u16(50, 1);
  entry(52, 256, 4, 1);
  u32(60, 80);
  u32(64, 0);
  u16(68, 12);
  u16(70, 8);
  u16(72, 8);
  return bytes;
}

for (const little of [true, false]) {
  test(`TIFF reads inline and external values in ${little ? "little" : "big"}-endian directories`, () => {
    const bytes = twoPageTiff(little);
    check(bytes, expected("TIFF", 100000, 512, 12, 2));
    check(bytes.subarray(0, 70), expected("TIFF", 100000, 512, 12, 2));
    check(bytes.subarray(0, 69), expected("TIFF", 100000, 512, null, 2));
    check(bytes.subarray(0, 52), expected("TIFF", 100000, 512, null, 2));
    check(bytes.subarray(0, 51), expected("TIFF", 100000, 512, null, 1));
    check(bytes.subarray(0, 33), expected("TIFF", 100000, null, null, 1));
    check(bytes.subarray(0, 9), expected("TIFF"));
  });
}

test("TIFF stops at a repeated directory or a pointer beyond the file", () => {
  const bytes = twoPageTiff(true);
  for (const target of [8, 50, 0xffffffff]) {
    bytes.writeUInt32LE(target, 64);
    check(bytes, expected("TIFF", 100000, 512, 12, 2));
  }
  bytes.writeUInt32LE(8, 46);
  check(bytes, expected("TIFF", 100000, 512, 12, 1));
  check(Buffer.from("49492a0001", "hex"), expected("TIFF", null, null, null, 1));
});

test("TIFF validates tag types, element counts and individual value offsets", () => {
  const bytes = twoPageTiff(true);
  bytes.writeUInt32LE(0x80000000, 18);
  bytes.writeUInt32LE(0, 26);
  bytes.writeUInt16LE(1, 36);
  check(bytes, expected("TIFF", null, null, null, 2));
  bytes.writeUInt16LE(4, 36);
  bytes.writeUInt32LE(0xffffffff, 38);
  bytes.writeUInt32LE(100005, 68);
  check(bytes, expected("TIFF", null, null, 100005, 2));
  bytes.writeUInt32LE(0xffffffff, 42);
  check(bytes, expected("TIFF", null, null, null, 2));
});

test("TIFF stops after 65,536 distinct directories", () => {
  const pages = 65537;
  const bytes = Buffer.alloc(8 + pages * 6);
  bytes.write("II");
  bytes.writeUInt16LE(42, 2);
  bytes.writeUInt32LE(8, 4);
  for (let offset = 8; offset + 6 < bytes.length; offset += 6) bytes.writeUInt32LE(offset + 6, offset + 2);
  check(bytes, expected("TIFF", null, null, null, 65536));
});

function chunk(id, payload) {
  const header = Buffer.alloc(8);
  header.write(id);
  header.writeUInt32BE(payload.length, 4);
  return Buffer.concat([header, payload, Buffer.alloc(payload.length % 2)]);
}
function form(type, ...parts) {
  return chunk("FORM", Buffer.concat([Buffer.from(type), ...parts]));
}
function document(type, ...parts) {
  return Buffer.concat([Buffer.from("AT&T"), form(type, ...parts)]);
}
function pageInfo(width, height) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt16BE(width);
  bytes.writeUInt16BE(height, 2);
  return chunk("INFO", bytes);
}
const bundled = chunk("DIRM", Buffer.from([0x81, 0, 7]));
const page = form("DJVU", pageInfo(600, 800));

test("DjVu reads single-page INFO across odd-sized chunks and preserves a known page count", () => {
  const file = document("DJVU", chunk("JUNK", Buffer.from("abc")), pageInfo(1024, 257));
  check(file, expected("DJVU", 1024, 257, null, 1));
  check(file.subarray(0, -1), expected("DJVU", null, null, null, 1));
  check(file.subarray(0, 15), expected("DJVU"));
  check(document("DJVI", pageInfo(10, 20)), expected("DJVU"));
});

test("DjVu counts only inline page forms and reports available dimensions in truncated bundles", () => {
  const file = document("DJVM", bundled, form("DJVI"), page, form("DJVU", pageInfo(800, 1200)), form("THUM"));
  check(file, expected("DJVU", 600, 800, null, 2));
  check(file.subarray(0, -1), expected("DJVU", 600, 800));
  check(document("DJVM", bundled, form("THUM")), expected("DJVU"));
  check(document("DJVM", chunk("DIRM", Buffer.from([1, 0, 7]))), expected("DJVU"));
  check(document("DJVM", page), expected("DJVU", 600, 800));
});

test("DjVu falls back to later page dimensions until a width is known", () => {
  check(document("DJVM", bundled, form("DJVU", pageInfo(0, 12)), page), expected("DJVU", 600, 800, null, 2));
  check(document("DJVM", bundled, form("DJVU", pageInfo(25, 0)), page), expected("DJVU", 25, null, null, 2));
});

test("DjVu respects the outer FORM boundary and stops walking at an empty chunk", () => {
  const file = document("DJVM", bundled, page);
  check(Buffer.concat([file, page]), expected("DJVU", 600, 800, null, 1));
  check(document("DJVM", bundled, page, chunk("JUNK", Buffer.alloc(0)), page), expected("DJVU", 600, 800, null, 1));
});
