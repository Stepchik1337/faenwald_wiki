import { Buffer } from "node:buffer";

// Bound bulk JSON parameters before sending statements over the libSQL HTTP API.
export function* jsonBatches(records: Iterable<unknown>) {
  let batch: string[] = [];
  let size = 0;
  for (const record of records) {
    const json = JSON.stringify(record);
    const bytes = Buffer.byteLength(json) + 1;
    if (batch.length && size + bytes > 256_000) {
      yield "[" + batch.join(",") + "]";
      batch = [];
      size = 0;
    }
    batch.push(json);
    size += bytes;
  }
  if (batch.length) yield "[" + batch.join(",") + "]";
}
