import { CONTENT_TYPE, imageSize, sniffKind } from '../common/image';
import { normalizePatientCode, quotaError } from './uploads.service';

const limits = { UPLOADS_PER_USER_HOUR: 20, UPLOADS_PER_IP_HOUR: 40, MAX_STUDIES: 300 };

describe('ліміти завантажень', () => {
  it('у межах лімітів: null', () => {
    expect(quotaError(5, { user: 15, ip: 35, studies: 295 }, limits)).toBeNull();
  });

  it('користувач: не більше 20 за годину, з кількістю, що лишилась', () => {
    const e = quotaError(3, { user: 18, ip: 0, studies: 0 }, limits);
    expect(e).toMatchObject({ code: 'UPLOAD_RATE_LIMITED', params: { max: 20, left: 2 } });
  });

  it('IP: не більше 40 за годину', () => {
    const e = quotaError(1, { user: 0, ip: 40, studies: 0 }, limits);
    expect(e).toMatchObject({ code: 'UPLOAD_RATE_LIMITED', params: { max: 40, left: 0 } });
  });

  it('усього досліджень: не більше 300, перевіряється першим', () => {
    const e = quotaError(2, { user: 20, ip: 40, studies: 299 }, limits);
    expect(e).toMatchObject({ code: 'DEMO_FULL', params: { max: 300 } });
  });
});

const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

const jpeg = (w: number, h: number) =>
  Buffer.from([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x04,
    0x00,
    0x00,
    0xff,
    0xc0,
    0x00,
    0x0b,
    0x08,
    h >> 8,
    h & 0xff,
    w >> 8,
    w & 0xff,
    0x01,
    0x01,
    0x11,
    0x00,
  ]);

describe('тип і розмір за вмістом', () => {
  it('PNG і JPEG розпізнаються, інше: null', () => {
    expect(sniffKind(png(1, 1))).toBe('png');
    expect(sniffKind(jpeg(1, 1))).toBe('jpeg');
    expect(sniffKind(Buffer.from('GIF89a'))).toBeNull();
    expect(sniffKind(Buffer.from('DICM'))).toBeNull();
    expect(CONTENT_TYPE.jpeg).toBe('image/jpeg');
  });

  it('розмір із заголовка IHDR / SOF', () => {
    expect(imageSize(png(1024, 1000))).toEqual({ width: 1024, height: 1000 });
    expect(imageSize(jpeg(2048, 1536))).toEqual({ width: 2048, height: 1536 });
    expect(imageSize(Buffer.from('nope'))).toBeNull();
  });
});

describe('номер пацієнта', () => {
  it.each([
    ['П-0042', 'П-0042'],
    ['p-42', 'П-0042'],
    ['42', 'П-0042'],
    ['П-x', null],
  ])('%s → %s', (raw, code) => expect(normalizePatientCode(raw)).toBe(code));
});
