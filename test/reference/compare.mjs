import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { detectFormat, probe } from "aspose-imaging-foss";

const formats = new Set();
let count = 0;
for await (const row of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { encoded, format, metadata } = JSON.parse(row);
  const data = Buffer.from(encoded, "base64");
  const input = data.toString("hex");
  assert.equal(detectFormat(data), format, `C# expected ${format} for ${input}`);
  const actual = probe(data);
  for (const field of Object.keys(metadata)) {
    assert.equal(actual[field], metadata[field], `${format}.${field} mismatch for ${input}`);
  }
  formats.add(format);
  count++;
}
assert.equal(formats.size, 15, "Expected all 14 formats and UNKNOWN");
console.log(`Matched C# detection and all five metadata fields on ${count} distinct inputs.`);
