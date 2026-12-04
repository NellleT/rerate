// Minimal ZIP reader — just enough for Letterboxd's export archive.
// Supports "stored" and "deflate" entries; inflating is done by the browser's
// native DecompressionStream, so there is no third-party dependency.

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** @returns {{ name: string, method: number, size: number, offset: number }[]} */
export function listZip(buffer) {
  const view = new DataView(buffer);
  const minEnd = Math.max(0, buffer.byteLength - 22 - 0xffff);

  let end = -1;
  for (let i = buffer.byteLength - 22; i >= minEnd; i--) {
    if (view.getUint32(i, true) === EOCD) { end = i; break; }
  }
  if (end < 0) throw new Error('Not a ZIP archive');

  const count = view.getUint16(end + 10, true);
  const names = new TextDecoder();
  const entries = [];

  let p = view.getUint32(end + 16, true);
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== CENTRAL) throw new Error('Corrupted ZIP directory');
    const nameLength = view.getUint16(p + 28, true);
    entries.push({
      method: view.getUint16(p + 10, true),
      size: view.getUint32(p + 20, true),
      offset: view.getUint32(p + 42, true),
      name: names.decode(new Uint8Array(buffer, p + 46, nameLength)),
    });
    p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return entries;
}

/** @returns {Promise<Uint8Array>} */
export async function readZipEntry(buffer, entry) {
  const view = new DataView(buffer);
  const o = entry.offset;
  if (view.getUint32(o, true) !== LOCAL) throw new Error('Corrupted ZIP entry');

  const start = o + 30 + view.getUint16(o + 26, true) + view.getUint16(o + 28, true);
  const data = new Uint8Array(buffer, start, entry.size);

  if (entry.method === 0) return data;
  if (entry.method === 8) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error(`Unsupported ZIP compression method ${entry.method}`);
}
