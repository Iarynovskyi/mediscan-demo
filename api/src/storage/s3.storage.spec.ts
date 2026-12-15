import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';

import { S3Storage } from './s3.storage';
import { keys } from './storage';

const settings = {
  endpoint: 'https://s3.example.test',
  region: 'eu-central-003',
  bucket: 'demo',
  accessKeyId: 'id',
  secretAccessKey: 'secret',
  defaultTtlSec: 300,
};

function mockClient(handler: (cmd: unknown) => unknown = () => ({})) {
  const sent: unknown[] = [];
  return {
    sent,
    client: {
      send: jest.fn(async (cmd: unknown) => {
        sent.push(cmd);
        return handler(cmd);
      }),
    },
  };
}

describe('S3Storage', () => {
  it('put: ключ, тип, розмір і sha256 у метаданих', async () => {
    const { client, sent } = mockClient();
    const s = new S3Storage(settings, client as never);
    const body = Buffer.from('png-bytes');
    const info = await s.put('studies/a/image.png', body, 'image/png');
    const sha = createHash('sha256').update(body).digest('hex');
    expect(info).toEqual({ key: 'studies/a/image.png', sizeBytes: 9, sha256: sha, contentType: 'image/png' });
    const cmd = sent[0] as PutObjectCommand;
    expect(cmd).toBeInstanceOf(PutObjectCommand);
    expect(cmd.input).toMatchObject({
      Bucket: 'demo',
      Key: 'studies/a/image.png',
      ContentType: 'image/png',
      ContentLength: 9,
      Metadata: { sha256: sha },
    });
  });

  it('get: повертає байти', async () => {
    const { client } = mockClient(() => ({
      Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) },
    }));
    const s = new S3Storage(settings, client as never);
    expect(await s.get('k')).toEqual(Buffer.from([1, 2, 3]));
  });

  it('exists: 404 → false, інші помилки прокидає', async () => {
    const notFound = Object.assign(new Error('nf'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
    const denied = Object.assign(new Error('denied'), { $metadata: { httpStatusCode: 403 } });
    let err: Error | null = notFound;
    const { client } = mockClient((cmd) => {
      expect(cmd).toBeInstanceOf(HeadObjectCommand);
      if (err) throw err;
      return {};
    });
    const s = new S3Storage(settings, client as never);
    expect(await s.exists('k')).toBe(false);
    err = null;
    expect(await s.exists('k')).toBe(true);
    err = denied;
    await expect(s.exists('k')).rejects.toThrow('denied');
  });

  it('delete: пачками по 1000, порожній список без запитів', async () => {
    const { client, sent } = mockClient(() => ({}));
    const s = new S3Storage(settings, client as never);
    await s.delete([]);
    expect(sent).toHaveLength(0);
    await s.delete(Array.from({ length: 2500 }, (_, i) => `k${i}`));
    expect(sent).toHaveLength(3);
    const sizes = (sent as DeleteObjectsCommand[]).map((c) => c.input.Delete!.Objects!.length);
    expect(sizes).toEqual([1000, 1000, 500]);
  });

  it('delete: помилки S3 не ковтає', async () => {
    const { client } = mockClient(() => ({ Errors: [{ Key: 'a', Code: 'AccessDenied' }] }));
    await expect(new S3Storage(settings, client as never).delete(['a'])).rejects.toThrow('AccessDenied');
  });

  it('signedUrl: TTL за замовчуванням 5 хв, ім’я файлу без лапок', async () => {
    const { client } = mockClient();
    const presign = jest.fn(async () => 'https://signed');
    const s = new S3Storage(settings, client as never, presign);
    expect(await s.signedUrl('studies/a/reports/x.pdf', { downloadName: 'r"1.pdf' })).toBe('https://signed');
    const [, cmd, opts] = presign.mock.calls[0] as unknown as [
      unknown,
      GetObjectCommand,
      { expiresIn: number },
    ];
    expect(opts.expiresIn).toBe(300);
    expect(cmd.input).toMatchObject({
      Bucket: 'demo',
      Key: 'studies/a/reports/x.pdf',
      ResponseContentDisposition: 'inline; filename="r1.pdf"',
    });
    await s.signedUrl('k', { ttlSec: 60 });
    expect((presign.mock.calls[1] as unknown as [unknown, unknown, { expiresIn: number }])[2].expiresIn).toBe(
      60,
    );
  });
});

describe('ключі об’єктів', () => {
  it('усе дослідження під одним префіксом (для видалення)', () => {
    const p = keys.studyPrefix('s1');
    expect(keys.image('s1', 'png').startsWith(p)).toBe(true);
    expect(keys.heatmap('s1', 'a1', 5).startsWith(p)).toBe(true);
    expect(keys.report('s1', 'system-uk-5').startsWith(p)).toBe(true);
    expect(keys.image('s1', 'jpg')).toBe('studies/s1/image.jpg');
  });
});
