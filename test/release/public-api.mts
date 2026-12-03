import type { FileHandle } from "node:fs/promises";
import type { Readable } from "node:stream";
import {
  detectFormat, detectFormatStream, probe, probeFile, probeFileAsync, probeStream,
  type ImageFormat, type ImageInfo,
} from "aspose-imaging-foss";

// Type-check the same imports and arguments used by a Node.js ESM consumer.
export async function inspect(data: Uint8Array, path: URL, file: FileHandle, stream: Readable, signal: AbortSignal) {
  const formats: ImageFormat[] = [detectFormat(data), await detectFormatStream(stream, { signal })];
  const images: ImageInfo[] = [
    probe(data), probeFile(path), probeFile(file.fd), await probeFileAsync(path),
    await probeFileAsync(file, { signal }), await probeStream(stream, { signal }),
  ];
  return { formats, images };
}
