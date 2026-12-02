import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { detectFormat, probe } from "aspose-imaging-foss";

const formats = new Set();
const metadataFormats = new Set();
let count = 0;
let metadataCount = 0;
for await (const row of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { encoded, format, metadata } = JSON.parse(row);
  const data = Buffer.from(encoded, "base64");
  const input = data.toString("hex");
  assert.equal(detectFormat(data), format, `C# expected ${format} for ${input}`);
  const expected = metadata ?? { format, width: null, height: null, bitDepth: null, frameCount: null };
  const actual = probe(data);
  for (const field of Object.keys(expected)) {
    assert.equal(actual[field], expected[field], `${format}.${field} mismatch for ${input}`);
  }
  formats.add(format);
  if (metadata !== null) {
    metadataFormats.add(format);
    metadataCount++;
  }
  count++;
}
assert.equal(formats.size, 15, "Expected all 14 formats and UNKNOWN");
assert.deepEqual(metadataFormats, new Set(["BMP", "ICO", "PSD", "EMF", "WMF", "JPEG", "PNG", "GIF", "WEBP", "TIFF", "DJVU", "DICOM"]));
console.log(`Matched C# detection on ${count} distinct inputs and all five metadata fields on ${metadataCount} inputs.`);
