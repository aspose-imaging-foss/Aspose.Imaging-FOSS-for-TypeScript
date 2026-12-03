import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readSync } from "node:fs";
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { setImmediate as tick } from "node:timers/promises";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { detectFormatStream, probe, probeFile, probeFileAsync, probeStream } from "aspose-imaging-foss";

const png = await readFile(new URL("./fixtures/animation.png", import.meta.url));
const expected = probe(png);
const signalOptions = (controller) => ({ signal: controller.signal });

async function tempFile(t, bytes) {
  const dir = await mkdtemp(join(tmpdir(), "imaging-io-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "image");
  await writeFile(path, bytes);
  return path;
}

test("sync and async file probes accept paths, file URLs and borrowed descriptors or handles", async (t) => {
  const path = await tempFile(t, png);
  const file = await open(path);
  try {
    const byte = Buffer.alloc(1);
    readSync(file.fd, byte, 0, 1, null);
    assert.deepEqual(probeFile(file.fd), expected);
    assert.deepEqual(probeFile(pathToFileURL(path)), expected);
    assert.deepEqual(await probeFileAsync(pathToFileURL(path)), expected);
    const results = await Promise.all([probeFileAsync(file), probeFileAsync(file)]);
    assert.deepEqual(results, [expected, expected]);
    readSync(file.fd, byte, 0, 1, null);
    assert.equal(byte[0], png[1]);
  } finally {
    await file.close();
  }
});

test("file probes skip large payloads and assemble short positioned reads", async (t) => {
  // Place a complete TIFF directory after a sparse region.
  const offset = 32 * 1024 * 1024;
  const header = Buffer.from("49492a0000000000", "hex");
  header.writeUInt32LE(offset, 4);
  const file = await open(await tempFile(t, header), "r+");
  try {
    const ifd = Buffer.from("010000010300010000004001000000000000", "hex");
    await file.write(ifd, 0, ifd.length, offset);
    const read = file.read.bind(file);
    let total = 0;
    file.read = async (buf, start, length, position) => {
      assert.ok(position < 4096 || position >= offset);
      const result = await read(buf, start, Math.min(7, length), position);
      total += result.bytesRead;
      return result;
    };
    const metadata = { format: "TIFF", width: 320, height: null, bitDepth: null, frameCount: 1 };
    assert.deepEqual(await probeFileAsync(file), metadata);
    assert.deepEqual(probeFile(file.fd), metadata);
    assert.equal(total, 4096 + ifd.length);
  } finally {
    await file.close();
  }
});

test("file errors and cancellation preserve the borrowed handle", async (t) => {
  const path = await tempFile(t, png);
  const reason = new Error("cancel read");
  await assert.rejects(probeFileAsync(path + ".missing", { signal: AbortSignal.abort(reason) }), (e) => e === reason);
  await assert.rejects(probeFileAsync(path + ".missing"), { code: "ENOENT" });
  const file = await open(path);
  try {
    const failure = new Error("read failed");
    file.read = async () => { throw failure; };
    await assert.rejects(probeFileAsync(file), (e) => e === failure);
    const controller = new AbortController();
    file.read = async () => { controller.abort(reason); return { bytesRead: 1 }; };
    await assert.rejects(probeFileAsync(file, signalOptions(controller)), (e) => e === reason);
    assert.deepEqual(probeFile(file.fd), expected);
  } finally {
    await file.close();
  }
});

test("file truncation after stat preserves the metadata in the remaining bytes", async (t) => {
  const file = await open(await tempFile(t, png), "r+");
  try {
    const read = file.read.bind(file);
    file.read = async (...args) => {
      await file.truncate(25);
      return read(...args);
    };
    assert.deepEqual(await probeFileAsync(file), probe(png.subarray(0, 25)));
  } finally {
    await file.close();
  }
});

test("stream probes assemble one-byte reads and preserve an open stream at EOF", async () => {
  const stream = new PassThrough({ autoDestroy: false });
  const result = probeStream(stream);
  for (const b of png) {
    stream.write(Buffer.from([b]));
    await tick();
  }
  stream.end();
  assert.deepEqual(await result, expected);
  assert.equal(stream.destroyed, false);
  assert.deepEqual(await probeStream(stream), probe(Buffer.alloc(0)));
  stream.destroy();
});

test("stream detection consumes only the prefix in byte mode and object mode", async () => {
  const bytes = Buffer.alloc(200, 0xa5);
  bytes.write("DICM", 128);
  for (const objectMode of [true, false]) {
    const stream = Readable.from([bytes.subarray(0, 17), bytes.subarray(17)], { objectMode });
    assert.equal(await detectFormatStream(stream), "DICOM");
    const rest = [];
    for await (const chunk of stream) rest.push(chunk);
    assert.deepEqual(Buffer.concat(rest), bytes.subarray(132));
  }
  assert.equal(await detectFormatStream(Readable.from([png.subarray(0, 8)])), "PNG");
});

test("cancelling an idle stream releases listeners and leaves it available for another read", async () => {
  const stream = new PassThrough();
  const reason = new Error("cancel idle read");
  for (const fn of [detectFormatStream, probeStream]) {
    const controller = new AbortController();
    const pending = fn(stream, signalOptions(controller));
    controller.abort(reason);
    await assert.rejects(pending, (e) => e === reason);
    assert.equal(getEventListeners(controller.signal, "abort").length, 0);
    for (const event of ["error", "end", "close", "readable"]) assert.equal(stream.listenerCount(event), 0);
  }
  assert.equal(stream.destroyed, false);
  stream.end(png);
  await assert.rejects(probeStream(stream, { signal: AbortSignal.abort(reason) }), (e) => e === reason);
  assert.deepEqual(await probeStream(stream), expected);
});

test("stream read errors, unexpected close and text-mode input reject", async () => {
  const failure = new Error("stream read failed");
  const broken = new PassThrough();
  const pending = probeStream(broken);
  broken.write(png.subarray(0, 20));
  broken.destroy(failure);
  await assert.rejects(pending, (e) => e === failure);
  const alreadyBroken = new PassThrough();
  alreadyBroken.destroy(failure);
  await assert.rejects(probeStream(alreadyBroken), (e) => e === failure);
  await tick();
  assert.equal(alreadyBroken.listenerCount("error"), 0);
  const closed = new PassThrough();
  const partial = probeStream(closed);
  closed.destroy();
  await assert.rejects(partial, /closed before end/);
  await assert.rejects(probeStream(Readable.from(["text"])), TypeError);
});
