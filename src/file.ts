import { closeSync, fstatSync, openSync, readSync, type PathLike } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import type { ImageInfo } from "./image-info.js";
import { probeRanges } from "./probe.js";

interface FileRead {
  position: number;
  buffer: Buffer;
}

// Keep one read-ahead window. Parsers can jump over pixel data without allocating space for it.
function* fileReads(size: number): Generator<FileRead, ImageInfo, number> {
  let parser = probeRanges(size);
  let step = parser.next();
  let start = 0;
  let window: Buffer = Buffer.alloc(0);
  while (!step.done) {
    const { offset, length } = step.value;
    if (offset < start || offset + length > start + window.length) {
      start = offset;
      window = Buffer.allocUnsafe(Math.min(size - offset, Math.max(4096, length)));
      let filled = 0;
      while (filled < window.length) {
        const read = yield { position: offset + filled, buffer: window.subarray(filled) };
        if (read === 0) break;
        filled += read;
      }
      if (filled < window.length) {
        // A file may have been truncated after stat(). Re-evaluate its container boundaries.
        size = start + filled;
        window = window.subarray(0, filled);
        parser = probeRanges(size);
        step = parser.next();
        continue;
      }
    }
    step = parser.next(window.subarray(offset - start, offset - start + length));
  }
  return step.value;
}

/** Probe a regular file from offset zero. A caller-supplied descriptor stays open. */
export function probeFile(file: PathLike | number): ImageInfo {
  const fd = typeof file === "number" ? file : openSync(file, "r");
  try {
    const stats = fstatSync(fd);
    if (!stats.isFile()) throw new TypeError("Expected a regular file");
    const reader = fileReads(stats.size);
    let step = reader.next();
    while (!step.done) {
      const { buffer, position } = step.value;
      step = reader.next(readSync(fd, buffer, 0, buffer.length, position));
    }
    return step.value;
  } finally {
    if (typeof file !== "number") closeSync(fd);
  }
}

/** Asynchronously probe a regular file. Positioned reads preserve a borrowed handle's offset. */
export async function probeFileAsync(file: PathLike | FileHandle, options: { signal?: AbortSignal } = {}): Promise<ImageInfo> {
  const { signal } = options;
  signal?.throwIfAborted();
  const borrowed = typeof file === "object" && "fd" in file;
  const handle = borrowed ? file : await open(file, "r");
  try {
    signal?.throwIfAborted();
    const stats = await handle.stat();
    signal?.throwIfAborted();
    if (!stats.isFile()) throw new TypeError("Expected a regular file");
    const reader = fileReads(stats.size);
    let step = reader.next();
    while (!step.done) {
      const { buffer, position } = step.value;
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      signal?.throwIfAborted();
      step = reader.next(bytesRead);
    }
    return step.value;
  } finally {
    if (!borrowed) await handle.close();
  }
}
