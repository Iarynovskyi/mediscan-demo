import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { describe, type ObjectStorage, type StoredObjectInfo } from './storage';

export interface S3Settings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  defaultTtlSec: number;
}

type Presign = (client: S3Client, cmd: GetObjectCommand, opts: { expiresIn: number }) => Promise<string>;

export class S3Storage implements ObjectStorage {
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(
    s: S3Settings,
    private readonly client: Pick<S3Client, 'send'> = new S3Client({
      endpoint: s.endpoint,
      region: s.region,
      credentials: { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
    private readonly presign: Presign = getSignedUrl,
  ) {
    this.bucket = s.bucket;
    this.ttl = s.defaultTtlSec;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObjectInfo> {
    const info = describe(key, body, contentType);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentLength: body.length,
        Metadata: { sha256: info.sha256 },
      }),
    );
    return info;
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!res.Body) throw new Error(`S3: порожнє тіло ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (e as Error).name === 'NotFound') return false;
      throw e;
    }
  }

  async delete(keys: string[]): Promise<void> {
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000);
      if (!chunk.length) continue;
      const res = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      if (res.Errors?.length) {
        throw new Error(`S3: не видалено ${res.Errors.length} об'єкт(ів): ${res.Errors[0].Code ?? ''}`);
      }
    }
  }

  signedUrl(key: string, opts: { ttlSec?: number; downloadName?: string } = {}): Promise<string> {
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ...(opts.downloadName
        ? { ResponseContentDisposition: `inline; filename="${opts.downloadName.replace(/"/g, '')}"` }
        : {}),
    });
    return this.presign(this.client as S3Client, cmd, { expiresIn: opts.ttlSec ?? this.ttl });
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }
}
