import { readFileSync } from "node:fs";
import test from "node:test";
import { check, expected } from "./check-probe.mjs";

const hex = (s) => Buffer.from(s.replaceAll(" ", ""), "hex");
const fixture = (name) => readFileSync(new URL("./fixtures/" + name, import.meta.url));

test("JPEG skips length-delimited segments, padding and standalone markers before SOF", () => {
  const prefix = Buffer.concat([hex("ffd8 ffe1 00ca"), Buffer.alloc(200, 0xff), hex("ff01 ffd0 ffffd7")]);
  const sof = hex("ffc2 0007 0c 0000 0400");
  check(Buffer.concat([prefix, sof]), expected("JPEG", 1024, null, 12, 1));
  check(Buffer.concat([prefix, sof.subarray(0, -1)]), expected("JPEG"));
});

test("JPEG ignores non-frame markers and stops at scan data or malformed segment lengths", () => {
  const sof = hex("ffc0 0007 08 000a 000f");
  for (const marker of ["ffc4", "ffc8", "ffcc"]) {
    check(Buffer.concat([hex("ffd8 " + marker + " 0004 abcd"), sof]), expected("JPEG", 15, 10, 8, 1));
  }
  for (const segment of ["ffda 0002", "ffe1 0001", "ffe1 ffff"]) {
    check(Buffer.concat([hex("ffd8 " + segment), sof]), expected("JPEG"));
  }
});

test("PNG reports IHDR independently of the APNG frame count", () => {
  const apng = fixture("animation.png");
  check(apng, expected("PNG", 12, 7, 8, 2));
  check(apng.subarray(0, 24), expected("PNG"));
  check(apng.subarray(0, 25), expected("PNG", 12, 7, 8));
  const invalid = Buffer.from(apng);
  invalid.writeUInt32BE(12, 8);
  check(invalid, expected("PNG"));
  const control = apng.indexOf("acTL");
  check(apng.subarray(0, control + 15), expected("PNG", 12, 7, 8));
  for (const count of [0, 0x80000000]) {
    const copy = Buffer.from(apng);
    copy.writeUInt32BE(count, control + 4);
    check(copy, expected("PNG", 12, 7, 8));
  }
});

test("PNG identifies a static image at its first IDAT and respects preceding chunk boundaries", () => {
  const ihdr = fixture("animation.png").subarray(0, 33);
  const idat = hex("00000005 49444154");
  check(Buffer.concat([ihdr, idat]), expected("PNG", 12, 7, 8, 1));
  for (const chunk of ["ffffffff 74455874", "00000000 49454e44 00000000", "00000001 6163544c 0000000000"]) {
    check(Buffer.concat([ihdr, hex(chunk), idat]), expected("PNG", 12, 7, 8));
  }
});

test("GIF skips color tables, extension blocks and image data when counting descriptors", () => {
  const screen = hex("474946383961 2800 1400 800000 2c212c212c21");
  const comment = Buffer.concat([hex("21fe ff"), Buffer.alloc(255, 0x2c), hex("00")]);
  const descriptor = hex("2c 0000 0000 0300 0300 80");
  const frame = Buffer.concat([descriptor, hex("2c212c212c21 02 03 2c002c 00")]);
  const prefix = Buffer.concat([screen, comment, frame]);
  check(screen.subarray(0, 12), expected("GIF"));
  check(Buffer.concat([screen, comment]), expected("GIF", 40, 20));
  check(Buffer.concat([prefix, descriptor.subarray(0, -1)]), expected("GIF", 40, 20, null, 1));
  check(Buffer.concat([prefix, descriptor]), expected("GIF", 40, 20, null, 2));
  for (const stop of [0x3b, 0x55]) {
    check(Buffer.concat([prefix, Buffer.from([stop]), frame]), expected("GIF", 40, 20, null, 1));
  }
});

function chunk(type, payload) {
  const header = Buffer.alloc(8);
  header.write(type);
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([header, payload, Buffer.alloc(payload.length % 2)]);
}

function riff(...chunks) {
  const header = Buffer.from("RIFF....WEBP");
  const file = Buffer.concat([header, ...chunks]);
  file.writeUInt32LE(file.length - 8, 4);
  return file;
}

test("WebP reads lossy, lossless and extended dimension fields", () => {
  const lossy = riff(chunk("VP8 ", hex("000000 9d012a 0140 02c0")));
  check(lossy, expected("WEBP", 1, 2, null, 1));
  lossy[23] = 0;
  check(lossy, expected("WEBP"));
  const lossless = Buffer.alloc(5);
  lossless[0] = 0x2f;
  lossless.writeUInt32LE(0xf0000000 + (1000 - 1) * 0x4000 + (321 - 1), 1);
  check(riff(chunk("VP8L", lossless)), expected("WEBP", 321, 1000, null, 1));
  lossless[0] = 0;
  check(riff(chunk("VP8L", lossless)), expected("WEBP"));
  check(riff(chunk("VP8X", hex("00000000 000001 020001"))), expected("WEBP", 65537, 65539, null, 1));
});

test("WebP counts animation frames only inside the declared RIFF with complete padded chunks", () => {
  const file = fixture("animation.webp");
  const known = expected("WEBP", 12, 7, null, 3);
  const incomplete = expected("WEBP", 12, 7);
  check(file, known);
  check(Buffer.concat([file, chunk("ANMF", Buffer.alloc(24))]), known);
  check(file.subarray(0, -1), incomplete);
  const missingPad = Buffer.from(file.subarray(0, -1));
  missingPad.writeUInt32LE(missingPad.length - 8, 4);
  check(missingPad, incomplete);
});

test("WebP requires a single animation header before the first frame", () => {
  const extended = chunk("VP8X", hex("02000000 0b0000 060000"));
  const anim = chunk("ANIM", Buffer.alloc(6));
  const frame = chunk("ANMF", Buffer.alloc(24));
  for (const rest of [[frame], [anim], [anim, anim, frame], [chunk("ANIM", Buffer.alloc(5)), frame],
    [anim, chunk("ANMF", Buffer.alloc(23))], [anim, frame, hex("0000")]]) {
    check(riff(extended, ...rest), expected("WEBP", 12, 7));
  }
  const bytes = riff(extended, anim, chunk("XMP ", hex("21")), frame);
  check(bytes, expected("WEBP", 12, 7, null, 1));
  bytes.writeUInt32LE(9, 16);
  check(bytes, expected("WEBP", 12, 7));
});
