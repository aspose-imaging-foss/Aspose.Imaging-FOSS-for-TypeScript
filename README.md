# Aspose.Imaging FOSS for TypeScript

A staged port of the C# image header library to TypeScript for Node.js 22 and later. The reference revision is `0f8899ff8372f6fd5b0d374a1c6b532b7c4cf92f`.

## Current API

`detectFormat(data: Uint8Array): ImageFormat` inspects up to 132 bytes of the supplied view and accepts Node.js buffers. It returns `UNKNOWN` for unrecognized signatures. APNG shares the PNG signature. The package provides ES modules and TypeScript declarations and uses only the standard runtime.

```ts
import { detectFormat, type ImageFormat } from "aspose-imaging-foss";

const header = Uint8Array.of(0xff, 0xd8, 0xff);
const format: ImageFormat = detectFormat(header); // "JPEG"
```

`probe(data: Uint8Array): ImageInfo` reads metadata from a byte array or Node.js buffer. Its fields are `format`, `width`, `height`, `bitDepth` and `frameCount`. Each numeric field is a positive integer or `null`.

| Format | Available metadata |
| --- | --- |
| JPEG | Dimensions and sample precision from the first start-of-frame marker, plus one frame. A deferred height is reported as `null`. |
| PNG/APNG | Dimensions and sample depth from IHDR. A complete acTL before the first IDAT supplies the animation frame count. IDAT without an earlier acTL indicates one frame. |
| GIF | Logical screen dimensions and the number of complete image descriptors encountered, including descriptors followed by truncated image data. |
| WebP | Canvas dimensions for VP8, VP8L and VP8X. Static images report one frame. Animated WebP reports a count only when the declared RIFF container has a valid ANIM header and complete frame chunks. |
| TIFF | Dimensions and per-channel bit depth from the first image directory in either byte order. The page count includes each distinct directory whose entry count can be read, up to 65,536. |
| DjVu | A single-page document reports one page. A complete bundled document counts inline page forms and skips shared resources. Indirect and truncated bundles report an unknown page count. Dimensions come from the first available page width and its corresponding height. |
| DICOM | Width from Columns, height from Rows and bit depth from Bits Allocated. The probe reads Implicit VR Little Endian and Explicit VR Little/Big Endian. It stops at Pixel Data or an undefined-length element and preserves fields already read. Frame count is `null`. |
| AVIF and HEIC | Dimensions come from the first spatial extent property (`ispe`) associated with the primary item. If the association is unavailable, the probe uses the largest `ispe` by area. Bit depth and frame count are `null`. |
| BMP | Dimensions, bit count and one frame for OS/2 core and later DIB headers. Top-down images report the magnitude of the height. |
| ICO | First entry dimensions and bit depth, plus the declared image count. A zero dimension byte represents 256 pixels. |
| PSD | Dimensions, per-channel bit depth and one frame. |
| EMF | Pixel dimensions calculated from inclusive device bounds and one frame. |
| WMF | Placeable headers with a nonzero units-per-inch value give dimensions at 96 DPI and one frame. Standard WMF headers give only the format. |

## Files and Node.js streams

`probeFile(pathOrFd)` reads a regular file synchronously. `await probeFileAsync(pathOrHandle, { signal })` uses asynchronous file reads. Paths may be strings, file URLs or buffers. Both functions start at offset zero, seek to metadata as needed and close files they open. Caller-supplied descriptors and file handles stay open at their original position.

`await probeStream(readable, { signal })` consumes the remaining bytes of a Node.js binary readable and buffers them for random-access parsing. For large local files, the file API can skip image payloads. `await detectFormatStream(readable, { signal })` consumes up to 132 bytes for detection and leaves the remainder available. Pass a stream with no other active consumer. Both functions respect the stream's own end-of-stream and auto-destroy behavior.

The options argument is optional. A pre-aborted signal rejects before opening a file or reading a stream. Cancellation rejects with the signal's reason, including while a stream is waiting for data. Read errors propagate to the caller.

```ts
import { probeFileAsync, probeStream } from "aspose-imaging-foss";
import { Readable } from "node:stream";

const info = await probeFileAsync("scan.tif");
const fromStream = await probeStream(Readable.from([Uint8Array.of(0xff, 0xd8, 0xff)]));
```

## Build and test

Run `npm ci` and `npm test` from this directory. The tests import the compiled public entry point and cover all 14 formats, short inputs, nonzero byte offsets, signature precedence, and ISO file type box boundaries.

With Git, Bash, .NET 10 SDK and a local clone of the C# repository, run the optional reference check:

```sh
npm run test:reference -- ../Aspose.Imaging.Foss
```

It builds the pinned C# sources in a temporary directory and compares both implementations on the original samples, encoded APNG and WebP animations, every prefix of each sample, single-byte mutations and overlapping signatures. It checks format detection and all five metadata fields for all 14 formats and unrecognized input through the byte array, file and stream APIs.

## Release verification

Run the same check as GitHub Actions from a clean checkout with Node.js, npm, Bash, Git, the .NET 10 SDK and a local clone of the C# repository:

```sh
npm ci
npm run verify:release -- ../Aspose.Imaging.Foss
```

The command builds an npm tarball and installs it into a temporary ESM consumer. It type-checks the public declarations, runs the test suite against the installed package, and compares the installed byte array, file and stream APIs with the pinned C# implementation. GitHub Actions runs this check on pushes and pull requests using Node.js 22.0.0, 24.x and 26.x.

## Porting milestones

Each milestone ends with a working public API or a testable group of formats and its own review.

| Stage | Scope | Acceptance check |
| --- | --- | --- |
| 1. Format detection (complete) | ESM package, declarations and byte signatures for all 14 formats | Compare detection with C# for complete, truncated and ambiguous headers. |
| 2. Header metadata (complete) | Add `ImageInfo` and an in-memory probe for BMP, ICO, PSD, EMF and WMF | Match dimensions, bit depth, image count and unknown fields for each header variant. |
| 3. Photos and animation (complete) | JPEG, PNG/APNG, GIF and WebP metadata | Check dimensions and frame counts on static, animated and truncated images. |
| 4. Document pages (complete) | TIFF directories and DjVu pages | Verify both TIFF byte orders, cyclic directories, and complete and partial DjVu bundles. |
| 5. DICOM (complete) | Transfer syntax, Rows, Columns and BitsAllocated | Check implicit and explicit VR, both supported byte orders, and stopping at pixel data. |
| 6. AVIF and HEIC (complete) | Primary image selection and bounded ISO box traversal | Match property associations, fallback dimensions and extended 64-bit box sizes. |
| 7. Node.js I/O (complete) | File and stream probes, asynchronous reads and AbortSignal | Check short reads, errors, cancellation, and ownership of caller-supplied resources. |
| 8. Release verification (complete) | Repeatable cross-language checks and npm package validation | Exercise the installed tarball and compare all five result fields against C# in CI. |
