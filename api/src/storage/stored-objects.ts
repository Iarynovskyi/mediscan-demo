import { Inject, Injectable } from '@nestjs/common';

import type { StoredObject } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OBJECT_STORAGE, type ObjectStorage } from './storage';

@Injectable()
export class StoredObjects {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const info = await this.storage.put(key, body, contentType);
    return this.prisma.storedObject.upsert({
      where: { key },
      create: info,
      update: { sizeBytes: info.sizeBytes, sha256: info.sha256, contentType: info.contentType },
    });
  }

  signedUrl(key: string, downloadName?: string): Promise<string> {
    return this.storage.signedUrl(key, { downloadName });
  }
}
