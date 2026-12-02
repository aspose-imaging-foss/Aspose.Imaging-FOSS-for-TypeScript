import test from "node:test";
import { check, expected } from "./check-probe.mjs";

const preamble = Buffer.alloc(132);
preamble.write("DICM", 128);
const hex = (text) => Buffer.from(text.replaceAll(" ", ""), "hex");
const file = (...elements) => Buffer.concat([preamble, ...elements]);

function transferSyntax(uid) {
  const header = hex("0200 1000 5549 0000");
  const bytes = Buffer.from(uid, "ascii");
  header.writeUInt16LE(bytes.length, 6);
  return Buffer.concat([header, bytes]);
}

const explicitLE = hex("2800 1000 5553 0200 0002 2800 1100 5553 0200 0101 2800 0001 5553 0200 1000");
const explicitBE = hex("0028 0010 5553 0002 0200 0028 0011 5553 0002 0101 0028 0100 5553 0002 0010");
const implicitLE = hex("2800 1000 02000000 0002 2800 1100 02000000 0101 2800 0001 02000000 1000");
const complete = expected("DICOM", 257, 512, 16);

test("DICOM selects data set encoding from little-endian File Meta Information", () => {
  const otherMeta = hex("0200 0100 4f42 0000 02000000 0001");
  for (const [uid, dataset] of [
    ["1.2.840.10008.1.2\0", implicitLE],
    ["1.2.840.10008.1.2.2 ", explicitBE],
    ["1.2.840.10008.1.2.1\0", explicitLE],
    ["1.2.840.10008.1.2.4.50", explicitLE],
  ]) {
    check(file(transferSyntax(uid), otherMeta, dataset), complete);
  }
  check(file(otherMeta, explicitLE), complete);
  check(file(explicitLE), complete);
});

test("DICOM bounds the Transfer Syntax UID and handles incomplete File Meta Information", () => {
  const maxUID = "1.2.840.10008.1.2.2".padEnd(64, " ");
  check(file(transferSyntax(maxUID), explicitBE), complete);
  check(file(transferSyntax(maxUID + " "), explicitBE), expected("DICOM"));
  check(file(transferSyntax(maxUID).subarray(0, -1)), expected("DICOM"));
  check(file(hex("0200 1000 4f42 0000 ffffffff"), explicitLE), expected("DICOM"));
  check(file(transferSyntax("")), expected("DICOM"));
});

test("DICOM preserves complete fields on truncation and maps zero values to null", () => {
  for (const [length, result] of [
    [9, expected("DICOM")],
    [10, expected("DICOM", null, 512)],
    [19, expected("DICOM", null, 512)],
    [29, expected("DICOM", 257, 512)],
  ]) {
    check(file(explicitLE.subarray(0, length)), result);
  }
  const zeroRows = Buffer.from(explicitLE);
  zeroRows.writeUInt16LE(0, 8);
  check(file(zeroRows, explicitLE), expected("DICOM", 257, null, 16));
});

test("DICOM skips defined-length values including sequences and ignores unrelated tags", () => {
  const skipSequence = hex("0008 1111 5351 0000 0000001e");
  const otherGroup = hex("0018 0010 5553 0002 ffff");
  const wrongLength = hex("0028 0011 5553 0004 ffffffff");
  const info = file(transferSyntax("1.2.840.10008.1.2.2\0"), skipSequence, explicitBE, otherGroup, wrongLength);
  check(info, expected("DICOM"));
  check(Buffer.concat([info, explicitBE]), complete);
});

test("DICOM preserves metadata before Pixel Data or an undefined-length element", () => {
  const row = explicitLE.subarray(0, 10);
  const remaining = explicitLE.subarray(10);
  for (const stop of [
    hex("e07f 1000 4f57 0000 14000000"),
    hex("0800 1111 5351 0000 ffffffff"),
    hex("0800 1111 5351 0000 ff000000"),
  ]) {
    check(file(row, stop, remaining), expected("DICOM", null, 512));
  }
  check(file(transferSyntax("1.2.840.10008.1.2\0"), implicitLE.subarray(0, 10),
    hex("0800 1111 ffffffff"), implicitLE.subarray(10)), expected("DICOM", null, 512));
});

test("DICOM reads at most 100,000 data set elements", () => {
  const empty = hex("0800 0800 4353 0000");
  const prefix = Buffer.alloc(99_999 * empty.length, empty);
  const row = explicitLE.subarray(0, 10);
  check(file(prefix, row), expected("DICOM", null, 512));
  check(file(prefix, empty, row), expected("DICOM"));
});
