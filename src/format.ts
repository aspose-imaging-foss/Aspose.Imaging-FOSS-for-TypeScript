/** Container identified from the input header. APNG uses the PNG signature. */
export type ImageFormat =
  | "PNG" | "JPEG" | "GIF" | "BMP" | "WEBP" | "ICO" | "TIFF"
  | "PSD" | "EMF" | "WMF" | "DICOM" | "DJVU" | "AVIF" | "HEIC"
  | "UNKNOWN";

export const signatureBytes = 132;
const heicBrands = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);

export function matches(header: Uint8Array, offset: number, signature: string): boolean {
  if (offset + signature.length > header.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (header[offset + i] !== signature.charCodeAt(i)) return false;
  }
  return true;
}

function fileType(header: Uint8Array, view: DataView): ImageFormat {
  const major = String.fromCharCode(...header.subarray(8, 12));
  if (heicBrands.has(major)) return "HEIC";
  if (major === "avif" || major === "avis") return "AVIF";

  // Compatible brands are four-byte entries inside the declared ftyp box.
  const size = view.getUint32(0);
  const end = size === 0 ? header.length : Math.min(size, header.length);
  for (let offset = 16; offset + 4 <= end; offset += 4) {
    if (matches(header, offset, "avif") || matches(header, offset, "avis")) return "AVIF";
  }
  return major === "mif1" || major === "mif2" ? "HEIC" : "UNKNOWN";
}

/** Inspect up to 132 bytes from the start of a Uint8Array or Node.js Buffer. */
export function detectFormat(data: Uint8Array): ImageFormat {
  const header = data.subarray(0, signatureBytes);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  if (matches(header, 0, "\x89PNG\r\n\x1a\n")) return "PNG";
  if (matches(header, 0, "\xff\xd8\xff")) return "JPEG";
  if (matches(header, 0, "GIF87a") || matches(header, 0, "GIF89a")) return "GIF";
  if (header.length >= 18 && matches(header, 0, "BM")) {
    const size = view.getUint32(14, true);
    if (size === 12 || (size >= 16 && size <= 64) || size === 108 || size === 124) return "BMP";
  }
  if (matches(header, 0, "RIFF") && matches(header, 8, "WEBP")) return "WEBP";
  if (matches(header, 0, "\x00\x00\x01\x00")) return "ICO";
  if (matches(header, 0, "II*\x00") || matches(header, 0, "MM\x00*")) return "TIFF";
  if (matches(header, 0, "8BPS")) return "PSD";
  if (matches(header, 0, "\x01\x00\x00\x00") && matches(header, 40, " EMF")) return "EMF";
  if (header.length >= 6) {
    if (matches(header, 0, "\x9a\xc6\xcd\xd7")) return "WMF";
    const type = view.getUint16(0, true);
    const words = view.getUint16(2, true);
    const version = view.getUint16(4, true);
    if ((type === 1 || type === 2) && words === 9 && (version === 0x0100 || version === 0x0300)) {
      return "WMF";
    }
  }
  if (matches(header, 128, "DICM")) return "DICOM";
  if (matches(header, 0, "AT&TFORM")) return "DJVU";
  if (header.length >= 12 && matches(header, 4, "ftyp")) return fileType(header, view);
  return "UNKNOWN";
}
