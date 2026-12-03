import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { detectFormat, detectFormatStream, probe, probeFile, probeFileAsync, probeStream } from "aspose-imaging-foss";

const formats = new Set();
let count = 0;
for await (const row of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const { encoded, format, metadata } = JSON.parse(row);
  const data = Buffer.from(encoded, "base64");
  const input = data.toString("hex");
  assert.equal(detectFormat(data), format, `C# expected ${format} for ${input}`);
  const stream = () => Readable.from([data.subarray(0, 7), data.subarray(7)]);
  assert.equal(await detectFormatStream(stream()), format, input);
  writeFileSync(process.argv[2], data);
  assert.deepEqual(probe(data), metadata, input);
  assert.deepEqual(probeFile(process.argv[2]), metadata, input);
  assert.deepEqual(await probeFileAsync(process.argv[2]), metadata, input);
  assert.deepEqual(await probeStream(stream()), metadata, input);
  formats.add(format);
  count++;
}
assert.equal(formats.size, 15, "Expected all 14 formats and UNKNOWN");
console.log(`Matched C# detection and all five metadata fields on ${count} distinct inputs.`);
