/** WOFF 1 is an ordinary OpenType file with compressed tables. HarfBuzz reads only the plain form. */

async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Response(data).body as ReadableStream<Uint8Array<ArrayBuffer>>;
  return new Uint8Array(await new Response(stream.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
}

/** Unpacks a WOFF file. Anything else, such as a plain .ttf, is returned as it is. */
export async function unpackWoff(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const source = new DataView(bytes);
  if (bytes.byteLength < 44 || source.getUint32(0) !== 0x774f4646) return bytes;
  const count = source.getUint16(12);
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = 44 + i * 20;
      const packed = new Uint8Array(bytes, source.getUint32(at + 4), source.getUint32(at + 8));
      const length = source.getUint32(at + 12);
      const data = packed.length < length ? await inflate(packed) : packed;
      if (data.length !== length) throw new Error("Damaged font file");
      return { tag: source.getUint32(at), checksum: source.getUint32(at + 16), data };
    }),
  );
  const padded = (n: number) => (n + 3) & ~3;
  const out = new Uint8Array(12 + count * 16 + tables.reduce((sum, t) => sum + padded(t.data.length), 0));
  const view = new DataView(out.buffer);
  const log = Math.floor(Math.log2(count));
  view.setUint32(0, source.getUint32(4));
  view.setUint16(4, count);
  view.setUint16(6, 16 << log);
  view.setUint16(8, log);
  view.setUint16(10, count * 16 - (16 << log));
  let offset = 12 + count * 16;
  tables.forEach((t, i) => {
    const at = 12 + i * 16;
    view.setUint32(at, t.tag);
    view.setUint32(at + 4, t.checksum);
    view.setUint32(at + 8, offset);
    view.setUint32(at + 12, t.data.length);
    out.set(t.data, offset);
    offset += padded(t.data.length);
  });
  return out.buffer;
}
