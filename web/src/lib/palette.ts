export function jet(v: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, v / 255));
  const r = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * x - 3)));
  const g = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * x - 2)));
  const b = Math.min(1, Math.max(0, 1.5 - Math.abs(4 * x - 1)));
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export const ALPHA_FLOOR = 40;

export function alphaOf(v: number): number {
  if (v <= ALPHA_FLOOR) return 0;
  return Math.round(Math.min(1, (v - ALPHA_FLOOR) / (200 - ALPHA_FLOOR)) * 255);
}

export function buildLut(): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let v = 0; v < 256; v++) {
    const [r, g, b] = jet(v);
    lut.set([r, g, b, alphaOf(v)], v * 4);
  }
  return lut;
}

export function colorize(data: Uint8ClampedArray, lut: Uint8ClampedArray = buildLut()): Uint8ClampedArray {
  for (let i = 0; i < data.length; i += 4) {
    const v = data[i];
    data[i] = lut[v * 4];
    data[i + 1] = lut[v * 4 + 1];
    data[i + 2] = lut[v * 4 + 2];
    data[i + 3] = lut[v * 4 + 3];
  }
  return data;
}

export function lutTables(lut: Uint8ClampedArray = buildLut()): [string, string, string, string] {
  const ch = (c: number) =>
    Array.from({ length: 256 }, (_, v) => +(lut[v * 4 + c] / 255).toFixed(4)).join(' ');
  return [ch(0), ch(1), ch(2), ch(3)];
}

export function lutAt(tables: readonly string[], v: number): [number, number, number, number] {
  const k = Math.min(255, Math.floor((v / 255) * 256));
  return tables.map((t) => Math.round(Number(t.split(' ')[k]) * 255)) as [number, number, number, number];
}
