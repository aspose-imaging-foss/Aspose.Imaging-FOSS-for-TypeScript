import test from "node:test";
import { check, expected } from "./check-probe.mjs";

function u32(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}

function box(type, ...parts) {
  const payload = Buffer.concat(parts);
  return Buffer.concat([u32(8 + payload.length), Buffer.from(type), payload]);
}

const flags = u32(0);
const avif = box("ftyp", Buffer.from("avif"), flags);
const heic = box("ftyp", Buffer.from("heic"), flags);
const ispe = (width, height) => box("ispe", flags, u32(width), u32(height));
const properties = (...items) => box("ipco", ...items);
const meta = (...items) => box("meta", flags, ...items);
const pitm = box("pitm", flags, Buffer.from([0, 7]));
const small = ispe(320, 240);
const large = ispe(1080, 1920);
const sizes = properties(box("hvcC"), large, small);
const association = box("ipma", flags, u32(2), Buffer.from([0, 9, 1, 0x82, 0, 7, 2, 0x81, 0x83]));

test("the primary item's first associated ispe takes precedence over larger images", () => {
  for (const [ftyp, format] of [[avif, "AVIF"], [heic, "HEIC"]]) {
    const bytes = Buffer.concat([ftyp, meta(box("iprp", association, sizes), pitm)]);
    check(bytes, expected(format, 320, 240));
  }
});

test("32-bit item IDs and 15-bit property indices retain their high bits", () => {
  const padding = Buffer.alloc(126 * 8, box("free"));
  const props = properties(large, padding, small); // property 128 is beyond the narrow index range
  const primary = box("pitm", u32(0x01000000), u32(0x80010007));
  const entries = box("ipma", u32(0x01000001), u32(2),
    u32(7), Buffer.from([1, 0x80, 1]), u32(0x80010007), Buffer.from([1, 0x80, 0x80]));
  check(Buffer.concat([heic, meta(primary, box("iprp", props, entries))]), expected("HEIC", 320, 240));
});

test("invalid ipma data falls back to the largest area or a later association box", () => {
  const incomplete = box("ipma", flags, u32(1), Buffer.from([0, 7, 2, 0x83]));
  const noExtent = box("ipma", flags, u32(1), Buffer.from([0, 7, 2, 0, 1]));
  const oversized = box("ipma", association.subarray(8), Buffer.alloc(1024 * 1024));
  for (const earlier of [incomplete, noExtent, oversized]) {
    check(Buffer.concat([avif, meta(pitm, box("iprp", sizes, earlier))]), expected("AVIF", 1080, 1920));
    check(Buffer.concat([avif, meta(pitm, box("iprp", sizes, earlier, association))]), expected("AVIF", 320, 240));
  }
});

test("ispe fallback compares areas exactly and uses the last extent on ties", () => {
  function fallback(...extents) {
    return Buffer.concat([avif, meta(box("iprp", properties(...extents)))]);
  }
  check(fallback(ispe(2000000000, 2000000000), ispe(1999999999, 2000000001)),
    expected("AVIF", 2000000000, 2000000000));
  check(fallback(ispe(6, 4), ispe(3, 8)), expected("AVIF", 3, 8));
  check(fallback(ispe(0xffffffff, 5)), expected("AVIF", null, 5));
  check(fallback(ispe(0, 5)), expected("AVIF", null, 5));
});

test("extended and zero-size boxes are bounded by the enclosing box", () => {
  const extent = Buffer.concat([u32(1), Buffer.from("ispe"), Buffer.from("000000000000001c", "hex"),
    small.subarray(8)]);
  const container = Buffer.concat([u32(0), Buffer.from("iprp"), properties(extent)]);
  const payload = Buffer.concat([flags, container]);
  for (const extendedSize of [BigInt(16 + payload.length), (1n << 64n) - 1n, 15n]) {
    const length = Buffer.alloc(8);
    length.writeBigUInt64BE(extendedSize);
    const file = Buffer.concat([heic, u32(1), Buffer.from("meta"), length, payload]);
    check(file, extendedSize < 16n ? expected("HEIC") : expected("HEIC", 320, 240));
  }
  const truncated = properties(extent.subarray(0, -1));
  check(Buffer.concat([heic, meta(box("iprp", truncated, Buffer.from([0xf0])))]), expected("HEIC"));
  check(Buffer.concat([heic, u32(1), Buffer.from("meta"), flags]), expected("HEIC"));
  check(Buffer.concat([heic, u32(7), Buffer.from("free"), meta(container)]), expected("HEIC"));
});

test("unrelated containers and oversized property payloads cannot supply dimensions", () => {
  const tooLong = box("ispe", large.subarray(8), Buffer.alloc(53));
  const tooShort = box("ispe", large.subarray(8, -1));
  const outside = box("mdat", meta(box("iprp", properties(large))));
  check(Buffer.concat([heic, outside, meta(box("iprp", properties(tooLong, tooShort, small)))]),
    expected("HEIC", 320, 240));
  const oversizedPrimary = box("pitm", pitm.subarray(8), Buffer.alloc(59));
  check(Buffer.concat([avif, meta(oversizedPrimary, box("iprp", sizes, association))]),
    expected("AVIF", 1080, 1920));
});

test("the last addressable property has index 32767", () => {
  const padding = Buffer.alloc(0x7ffe * 8, box("free"));
  check(Buffer.concat([heic, meta(box("iprp", properties(padding, small, large)))]), expected("HEIC", 320, 240));
});
