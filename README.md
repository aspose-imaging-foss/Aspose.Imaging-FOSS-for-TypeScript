# Aspose.Imaging FOSS for TypeScript

A staged port of the C# image header library to TypeScript for Node.js 22 and later. The reference revision is `0f8899ff8372f6fd5b0d374a1c6b532b7c4cf92f`.

## Current API

The first milestone provides `detectFormat(data: Uint8Array): ImageFormat`. It inspects up to 132 bytes of the supplied view and accepts Node.js buffers. It returns `UNKNOWN` for unrecognized signatures. APNG shares the PNG signature. The package provides ES modules and TypeScript declarations and uses only the standard runtime.

```ts
import { detectFormat, type ImageFormat } from "aspose-imaging-foss";

const header = Uint8Array.of(0xff, 0xd8, 0xff);
const format: ImageFormat = detectFormat(header); // "JPEG"
```

## Build and test

Run `npm ci` and `npm test` from this directory. The tests import the compiled public entry point and cover all 14 formats, short inputs, nonzero byte offsets, signature precedence, and ISO file type box boundaries.

With Git, Bash, .NET 10 SDK and a local clone of the C# repository, run the optional signature parity check:

```sh
npm run test:reference -- ../Aspose.Imaging.Foss
```

It builds the pinned C# sources in a temporary directory and compares both implementations on the original samples, all header prefixes, byte mutations and overlapping signatures.

## Porting milestones

Each milestone ends with a working public API or a testable group of formats and its own review.

| Stage | Scope | Acceptance check |
| --- | --- | --- |
| 1. Format detection (complete) | ESM package, declarations and byte signatures for all 14 formats | Compare detection with C# for complete, truncated and ambiguous headers. |
| 2. Header metadata | Add `ImageInfo` and an in-memory probe for BMP, ICO, PSD, EMF and WMF | Match dimensions, bit depth, image count and unknown fields for each header variant. |
| 3. Photos and animation | JPEG, PNG/APNG, GIF and WebP metadata | Check dimensions and frame counts on static, animated and truncated images. |
| 4. Document pages | TIFF directories and DjVu pages | Verify both TIFF byte orders, cyclic directories, and complete and partial DjVu bundles. |
| 5. DICOM | Transfer syntax, Rows, Columns and BitsAllocated | Check implicit and explicit VR, both supported byte orders, and stopping at pixel data. |
| 6. AVIF and HEIC | Primary image selection and bounded ISO box traversal | Match property associations, fallback dimensions and extended 64-bit box sizes. |
| 7. Node.js I/O | File and stream probes, asynchronous reads and AbortSignal | Check short reads, errors, cancellation, and ownership of caller-supplied resources. |
| 8. Release verification | Repeatable cross-language checks and npm package validation | Exercise the installed tarball and compare all five result fields against C# in CI. |
