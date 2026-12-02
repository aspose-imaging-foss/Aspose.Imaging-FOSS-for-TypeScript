import assert from "node:assert/strict";
import { probe } from "aspose-imaging-foss";

export function expected(format, width = null, height = null, bitDepth = null, frameCount = null) {
  return { format, width, height, bitDepth, frameCount };
}

// Surround the view with unrelated bytes to catch offset and length mistakes.
export function check(header, result) {
  const backing = Buffer.alloc(header.length + 32, 0xab);
  header.copy(backing, 7);
  const slice = backing.subarray(7, 7 + header.length);
  assert.deepEqual(probe(slice), result);
  assert.deepEqual(probe(new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength)), result);
}
