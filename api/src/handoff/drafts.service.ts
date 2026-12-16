import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import type { Session } from '../auth/session.store';
import { apiError } from '../common/api-error';
import { Counters } from '../common/counters';
import { CONTENT_TYPE, EXTENSION, sniffKind } from '../common/image';
import type { Draft } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OBJECT_STORAGE, type ObjectStorage } from '../storage/storage';
import type { UploadFormDto, UploadResultDto } from '../uploads/upload.dto';
import { type UploadedFileLike, UploadsService } from '../uploads/uploads.service';

export const DRAFT_TTL_MS = 24 * 3_600_000;
export const MAX_DRAFTS = 20;
export const DRAFTS_PER_HOUR = 30;

export const draftKey = (userId: string, id: string, ext: string) => `drafts/${userId}/${id}.${ext}`;

export interface DraftDto {
  id: string;
  createdAt: Date;
  kind: string;
  sizeBytes: number;
  expiresAt: Date;
}

const toDto = (d: Draft): DraftDto => ({
  id: d.id,
  createdAt: d.createdAt,
  kind: d.kind,
  sizeBytes: d.sizeBytes,
  expiresAt: new Date(d.createdAt.getTime() + DRAFT_TTL_MS),
});

@Injectable()
export class DraftsService {
  private readonly log = new Logger('Drafts');

  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: Counters,
    private readonly audit: AuditService,
    private readonly uploads: UploadsService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  private fresh() {
    return { gt: new Date(Date.now() - DRAFT_TTL_MS) };
  }

  async fromPhone(file: UploadedFileLike | undefined, phone: Session, ip: string | null): Promise<DraftDto> {
    if (!file?.buffer?.length) throw new BadRequestException(apiError('UPLOAD_NO_FILES', 'Add a photo'));
    const kind = sniffKind(file.buffer);
    if (!kind)
      throw new BadRequestException(
        apiError('UPLOAD_UNSUPPORTED_TYPE', 'Expected JPEG or PNG (the content is checked)'),
      );
    const waiting = await this.prisma.draft.count({
      where: { userId: phone.userId, createdAt: this.fresh() },
    });
    if (waiting >= MAX_DRAFTS) {
      throw new HttpException(
        apiError('DRAFTS_FULL', `At most ${MAX_DRAFTS} unsent photos: send them from the computer first`, {
          max: MAX_DRAFTS,
        }),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const hour = await this.counters.incr(`drafts:${phone.userId}`, 3_600_000);
    if (hour.count > DRAFTS_PER_HOUR) {
      throw new HttpException(
        apiError('UPLOAD_RATE_LIMITED', `At most ${DRAFTS_PER_HOUR} photos per hour`, {
          max: DRAFTS_PER_HOUR,
          left: 0,
        }),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const id = randomUUID();
    const key = draftKey(phone.userId, id, EXTENSION[kind]);
    await this.storage.put(key, file.buffer, CONTENT_TYPE[kind]);
    const row = await this.prisma.draft.create({
      data: {
        id,
        userId: phone.userId,
        handoffId: phone.handoffId ?? null,
        objectKey: key,
        kind,
        sizeBytes: file.buffer.length,
      },
    });
    await this.audit.record({
      action: 'phone_photo_sent',
      user: { id: phone.userId, login: phone.login },
      objectType: 'user',
      objectId: phone.userId,
      details: { draftId: id, handoffId: phone.handoffId, kind, sizeBytes: file.buffer.length },
      ip,
    });
    return toDto(row);
  }

  async sentBy(phone: Session): Promise<number> {
    if (!phone.handoffId) return 0;
    return this.prisma.draft.count({ where: { handoffId: phone.handoffId } });
  }

  async mine(me: Session): Promise<DraftDto[]> {
    const rows = await this.prisma.draft.findMany({
      where: { userId: me.userId, createdAt: this.fresh() },
      orderBy: { createdAt: 'asc' },
      take: MAX_DRAFTS,
    });
    return rows.map(toDto);
  }

  private async own(id: string, me: Session): Promise<Draft> {
    const d = await this.prisma.draft.findUnique({ where: { id } });
    if (!d || d.userId !== me.userId || d.createdAt.getTime() <= Date.now() - DRAFT_TTL_MS)
      throw new NotFoundException(apiError('DRAFT_NOT_FOUND', 'The photo is no longer available'));
    return d;
  }

  async image(id: string, me: Session): Promise<{ body: Buffer; contentType: string }> {
    const d = await this.own(id, me);
    return { body: await this.storage.get(d.objectKey), contentType: CONTENT_TYPE[d.kind] };
  }

  async submit(
    id: string,
    form: UploadFormDto,
    file: UploadedFileLike | undefined,
    me: Session,
    ip: string | null,
  ): Promise<UploadResultDto> {
    const d = await this.own(id, me);
    const buffer = file?.buffer?.length ? file.buffer : await this.storage.get(d.objectKey);
    const result = await this.uploads.upload(
      [{ buffer, size: buffer.length }],
      { ...form, device: 'mobile' },
      me,
      ip,
    );
    if (result.items[0]?.ok) await this.remove(d);
    return result;
  }

  async discard(id: string, me: Session): Promise<void> {
    await this.remove(await this.own(id, me));
  }

  private async remove(d: Pick<Draft, 'id' | 'objectKey'>): Promise<void> {
    await this.prisma.draft.deleteMany({ where: { id: d.id } });
    await this.storage
      .delete([d.objectKey])
      .catch((e: Error) => this.log.warn(`видалення ${d.objectKey}: ${e.message}`));
  }

  async sweep(now = new Date()): Promise<number> {
    const old = await this.prisma.draft.findMany({
      where: { createdAt: { lte: new Date(now.getTime() - DRAFT_TTL_MS) } },
      select: { id: true, objectKey: true },
      take: 500,
    });
    for (const d of old) await this.remove(d);
    if (old.length) this.log.log(`Видалено невідправлених фото з телефона: ${old.length}`);
    return old.length;
  }
}
