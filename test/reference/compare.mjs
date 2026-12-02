import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { detectFormat } from "aspose-imaging-foss";

const formats = new Set();
let count = 0;
for await (const row of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const [expected, encoded] = row.split(",");
  const data = Buffer.from(encoded, "base64");
  assert.equal(detectFormat(data), expected, `C# expected ${expected} for ${data.toString("hex")}`);
  formats.add(expected);
  count++;
}
assert.equal(formats.size, 15, "Expected all 14 formats and UNKNOWN");
console.log(`Matched C# on ${count} distinct inputs across all 14 formats and UNKNOWN.`);
