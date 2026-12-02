import assert from "node:assert/strict";
import test from "node:test";
import { detectFormat } from "aspose-imaging-foss";

const hex = (text) => Buffer.from(text.replaceAll(" ", ""), "hex");
const ascii = (text) => Buffer.from(text, "ascii");

function bmp(dibSize) {
  const header = Buffer.alloc(18);
  header.write("BM");
  header.writeUInt32LE(dibSize, 14);
  return header;
}

function ftyp(major, compatible = [], size = 16 + compatible.length * 4) {
  const header = Buffer.alloc(16 + compatible.length * 4);
  header.writeUInt32BE(size);
  header.write("ftyp" + major, 4);
  compatible.forEach((brand, i) => header.write(brand, 16 + 4 * i));
  return header;
}

const dicom = Buffer.concat([Buffer.alloc(128), ascii("DICM")]);
const emf = Buffer.alloc(44);
emf.writeUInt32LE(1);
emf.write(" EMF", 40);

const minimalHeaders = [
  ["PNG", hex("89 50 4e 47 0d 0a 1a 0a")],
  ["JPEG", hex("ff d8 ff")],
  ["GIF", ascii("GIF87a")], ["GIF", ascii("GIF89a")],
  ["BMP", bmp(40)],
  ["WEBP", ascii("RIFF1234WEBP")],
  ["ICO", hex("00 00 01 00")],
  ["TIFF", hex("4949 2a00")], ["TIFF", hex("4d4d 002a")],
  ["PSD", ascii("8BPS")], ["EMF", emf],
  ["WMF", hex("9ac6 cdd7 0000")], ["WMF", hex("0200 0900 0003")],
  ["DICOM", dicom], ["DJVU", ascii("AT&TFORM")],
  ["AVIF", ftyp("avif").subarray(0, 12)], ["HEIC", ftyp("heic").subarray(0, 12)]
];

for (const [index, [format, header]] of minimalHeaders.entries()) {
  test(`${format} signature #${index + 1} and every shorter prefix`, () => {
    const padded = Buffer.concat([Buffer.alloc(9, 0xff), header, Buffer.alloc(137, 0xff)]);
    const slice = padded.subarray(9, 9 + header.length);
    assert.equal(detectFormat(slice), format);
    const bytes = new Uint8Array(slice.buffer, slice.byteOffset, slice.length);
    assert.equal(detectFormat(bytes), format);
    for (let n = 0; n < bytes.length; n++) {
      assert.equal(detectFormat(bytes.subarray(0, n)), "UNKNOWN", `length ${n}`);
    }
  });
}

test("BMP requires a recognized DIB header size", () => {
  for (const size of [12, 16, 17, 40, 63, 64, 108, 124]) assert.equal(detectFormat(bmp(size)), "BMP");
  for (const size of [0, 11, 13, 15, 65, 107, 125, 0xffffffff]) assert.equal(detectFormat(bmp(size)), "UNKNOWN");
});

test("WMF checks type, word count and version together", () => {
  assert.equal(detectFormat(hex("0100 0900 0001")), "WMF");
  for (const invalid of ["0300 0900 0001", "0100 0800 0001", "0100 0900 0002"]) {
    assert.equal(detectFormat(hex(invalid)), "UNKNOWN");
  }
});

test("HEIC major brands take precedence over compatible AVIF brands", () => {
  for (const brand of ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]) {
    assert.equal(detectFormat(ftyp(brand, ["avif"])), "HEIC");
  }
  for (const brand of ["avif", "avis"]) assert.equal(detectFormat(ftyp(brand, ["heic"])), "AVIF");
  for (const brand of ["mif1", "mif2"]) {
    assert.equal(detectFormat(ftyp(brand)), "HEIC");
    assert.equal(detectFormat(ftyp(brand, ["heic", "avis"])), "AVIF");
  }
  assert.equal(detectFormat(ftyp("isom", ["heic"])), "UNKNOWN");
});

test("compatible brands respect box length, alignment and the 132-byte signature window", () => {
  assert.equal(detectFormat(ftyp("isom", ["avif"], 0)), "AVIF");
  assert.equal(detectFormat(ftyp("isom", ["avif"], 19)), "UNKNOWN");
  assert.equal(detectFormat(ftyp("isom", ["xavi", "f123"])), "UNKNOWN");
  assert.equal(detectFormat(ftyp("isom", [...Array(28).fill("isom"), "avis"])), "AVIF");
  assert.equal(detectFormat(ftyp("isom", [...Array(29).fill("isom"), "avis"])), "UNKNOWN");
});

test("DICOM uses the exact preamble offset and respects earlier matching formats", () => {
  assert.equal(detectFormat(Buffer.concat([Buffer.of(0), dicom])), "UNKNOWN");
  const overlap = Buffer.from(dicom);
  overlap.write("GIF89a");
  assert.equal(detectFormat(overlap), "GIF");
  overlap.write("BM");
  assert.equal(detectFormat(overlap), "DICOM");
});

test("RIFF alone does not identify WebP", () => {
  assert.equal(detectFormat(ascii("RIFF1234WAVE")), "UNKNOWN");
});
