/** A zip made for a test, compressed as Excel does. `size` is a lie about how big each file is. */
export async function zipOf(files: Record<string, string>, { size }: { size?: number } = {}): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let offset = 0;
  const numbers = (...fields: [size: 2 | 4, value: number][]) => Uint8Array.from(fields.flatMap(([length, value]) => Array.from({ length }, (_, at) => (value >>> (8 * at)) & 0xFF)));
  for (const [name, content] of Object.entries(files)) {
    const path = new TextEncoder().encode(name);
    const plain = new TextEncoder().encode(content);
    const packed = new Uint8Array(await new Response(new ReadableStream<Uint8Array<ArrayBuffer>>({ start: (stream) => { stream.enqueue(plain); stream.close(); } }).pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    // Sizes and checksum after the data, as many programs leave them, so only the index has them.
    const local = numbers([4, 0x04034B50], [2, 20], [2, 8], [2, 8], [4, 0], [4, 0], [4, 0], [4, 0], [2, path.length], [2, 0]);
    index.push(numbers([4, 0x02014B50], [2, 20], [2, 20], [2, 8], [2, 8], [4, 0], [4, 0], [4, packed.length], [4, size ?? plain.length], [2, path.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), path);
    parts.push(local, path, packed);
    offset += local.length + path.length + packed.length;
  }
  const indexSize = index.reduce((sum, { length }) => sum + length, 0);
  const count = Object.keys(files).length;
  const end = numbers([4, 0x06054B50], [2, 0], [2, 0], [2, count], [2, count], [4, indexSize], [4, offset], [2, 0]);
  return new Uint8Array(await new Blob([...parts, ...index, end] as BlobPart[]).arrayBuffer());
}
