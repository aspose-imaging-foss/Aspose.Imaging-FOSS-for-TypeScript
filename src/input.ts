// Parsers request exact byte ranges. The caller supplies a memory view or performs positioned file reads.
export interface Range {
  offset: number;
  length: number;
}

export type Reads<T> = Generator<Range, T, Buffer>;
