import { isErrored, type Readable } from "node:stream";
import { detectFormat, signatureBytes, type ImageFormat } from "./format.js";
import type { ImageInfo } from "./image-info.js";
import { probe } from "./probe.js";

// Use paused-mode reads so early detection and cancellation leave the stream with its owner.
function readBytes(stream: Readable, limit: number, signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const chunks: Buffer[] = [];
    let total = 0;
    let scheduled: NodeJS.Immediate | undefined;
    let done = false;

    function cleanup() {
      done = true;
      if (scheduled) clearImmediate(scheduled);
      stream.off("readable", drain);
      stream.off("end", finish);
      // destroy(error) records the error before Node emits it on the next tick.
      if (!stream.errored || isErrored(stream)) stream.off("error", fail);
      stream.off("close", closed);
      signal?.removeEventListener("abort", abort);
    }
    function finish() {
      cleanup();
      try { resolve(Buffer.concat(chunks, total)); } catch (error) { reject(error); }
    }
    function fail(error: unknown) {
      cleanup();
      reject(error);
    }
    function closed() {
      if (stream.readableEnded) finish();
      else fail(stream.errored ?? new Error("Stream closed before end"));
    }
    function abort() {
      fail(signal?.reason);
    }
    function drain() {
      if (done || scheduled) return;
      try {
        for (let i = 0; i < 64; i++) {
          const remaining = limit - total;
          const chunk: unknown = stream.read(Number.isFinite(remaining) ? remaining : undefined);
          if (done || chunk === null) return;
          if (!(chunk instanceof Uint8Array)) throw new TypeError("Expected a binary readable stream");
          const used = Math.min(remaining, chunk.length);
          // Object-mode streams can return a whole chunk regardless of the requested size.
          if (used < chunk.length) stream.unshift(chunk.subarray(used));
          if (used > 0) chunks.push(Buffer.from(chunk.subarray(0, used)));
          total += used;
          if (total === limit) return finish();
        }
        // Allow scheduled cancellation even for a source that produces bytes synchronously.
        scheduled = setImmediate(() => { scheduled = undefined; drain(); });
      } catch (error) {
        fail(error);
      }
    }
    stream.once("error", fail);
    if (stream.errored) return fail(stream.errored);
    if (stream.readableEnded) return finish();
    if (stream.destroyed) return closed();
    stream.on("readable", drain);
    stream.once("end", finish);
    stream.once("close", closed);
    signal?.addEventListener("abort", abort, { once: true });
    drain();
  });
}

/** Consume at most the signature prefix from the current stream position. */
export async function detectFormatStream(stream: Readable, options: { signal?: AbortSignal } = {}): Promise<ImageFormat> {
  const header = await readBytes(stream, signatureBytes, options.signal);
  options.signal?.throwIfAborted();
  return detectFormat(header);
}

/** Buffer the remaining binary stream for random-access metadata parsing. */
export async function probeStream(stream: Readable, options: { signal?: AbortSignal } = {}): Promise<ImageInfo> {
  const data = await readBytes(stream, Infinity, options.signal);
  options.signal?.throwIfAborted();
  return probe(data);
}
