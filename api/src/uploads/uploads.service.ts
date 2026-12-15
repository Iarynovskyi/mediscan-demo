import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { analysisError, formatUploadError, uploadError } from '../analysis/analysis-error';
import { AuditService } from '../audit/audit.service';
import { hasRole } from '../auth/roles';
import type { Session } from '../auth/session.store';
import { apiError } from '../common/api-error';
import { studyLabel } from '../common/format';
import { newOpaqueId } from '../common/ids';
import { type ImageKind, sniffKind } from '../common/image';
import type { InputWarning } from '../common/types';
import { viewInfo } from '../common/view';
import { warningReason, type WarningReason } from '../common/warnings';
import { APP_CONFIG, type AppConfig } from '../config/config';
import type { Analysis, Patient, Study, StoredObject, Upload } from '../generated/prisma/client';
import { patientNameHash } from '../patients/pseudonym';
import { PrismaService } from '../prisma/prisma.service';
import { StoredObjects } from '../storage/stored-objects';
import { IntakeService } from '../studies/intake.service';
import {
  isApiErrorBody,
  normalizePatientCode,
  parseUploadMeta,
  type PatientStore,
  resolvePatient,
} from './metadata';
import type {
  PatientOptionDto,
  UploadConfigDto,
  UploadDto,
  UploadFormDto,
  UploadItemResultDto,
} from './upload.dto';

export interface UploadedFileLike {
  buffer: Buffer;
  size: number;
}

export const KIND_LABEL: Record<ImageKind, string> = { jpeg: 'JPEG', png: 'PNG' };
export const MAX_FILES = 5;
const HOUR_MS = 3_600_000;

export { normalizePatientCode } from './metadata';

function unreliableReason(warnings: InputWarning[]): WarningReason | null {
  const w = warnings.find((x) => x.severity === 'severe') ?? warnings[0];
  return w ? warningReason(w) : null;
}

export interface UploadQuota {
  user: number;
  ip: number;
  studies: number;
}

export function quotaError(
  files: number,
  used: UploadQuota,
  c: Pick<AppConfig, 'UPLOADS_PER_USER_HOUR' | 'UPLOADS_PER_IP_HOUR' | 'MAX_STUDIES'>,
): { code: string; message: string; params: Record<string, number> } | null {
  if (used.studies + files > c.MAX_STUDIES) {
    return {
      code: 'DEMO_FULL',
      message: `The demo holds at most ${c.MAX_STUDIES} studies. Try again later: uploads are removed after a few days.`,
      params: { max: c.MAX_STUDIES },
    };
  }
  if (used.user + files > c.UPLOADS_PER_USER_HOUR) {
    return {
      code: 'UPLOAD_RATE_LIMITED',
      message: `At most ${c.UPLOADS_PER_USER_HOUR} images per hour per user`,
      params: { max: c.UPLOADS_PER_USER_HOUR, left: Math.max(0, c.UPLOADS_PER_USER_HOUR - used.user) },
    };
  }
  if (used.ip + files > c.UPLOADS_PER_IP_HOUR) {
    return {
      code: 'UPLOAD_RATE_LIMITED',
      message: `At most ${c.UPLOADS_PER_IP_HOUR} images per hour from one address`,
      params: { max: c.UPLOADS_PER_IP_HOUR, left: Math.max(0, c.UPLOADS_PER_IP_HOUR - used.ip) },
    };
  }
  return null;
}

type UploadRow = Upload & {
  patient: Patient;
  study: (Study & { analysis: Analysis | null; image: StoredObject }) | null;
};

@Injectable()
export class UploadsService {
  private readonly log = new Logger(UploadsService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly intake: IntakeService,
    private readonly objects: StoredObjects,
    private readonly audit: AuditService,
  ) {}

  async config_(me: Session): Promise<UploadConfigDto> {
    const pub = new URL(this.config.PUBLIC_URL);
    const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(pub.hostname);
    const used = await this.prisma.upload.count({
      where: { userId: me.userId, createdAt: { gt: new Date(Date.now() - HOUR_MS) } },
    });
    return {
      mobileUrl: new URL('/m', pub).toString(),
      mobileReachable: !local,
      https: pub.protocol === 'https:',
      maxUploadMb: this.config.MAX_UPLOAD_MB,
      uploadsPerHour: this.config.UPLOADS_PER_USER_HOUR,
      uploadsLeft: Math.max(0, this.config.UPLOADS_PER_USER_HOUR - used),
      retentionDays: this.config.RETENTION_DAYS,
    };
  }

  async patientByName(name: string): Promise<PatientOptionDto[]> {
    const p = await this.prisma.patient.findUnique({
      where: { idHash: patientNameHash(this.config.PATIENT_ID_SECRET, name) },
      include: { studies: { select: { receivedAt: true }, orderBy: { receivedAt: 'desc' } } },
    });
    return p ? [this.option(p, 'name')] : [];
  }

  private option(
    p: Patient & { studies: { receivedAt: Date }[] },
    matchedBy: 'code' | 'name',
  ): PatientOptionDto {
    return {
      code: p.code,
      name: p.displayName,
      studies: p.studies.length,
      lastStudyAt: p.studies[0]?.receivedAt ?? null,
      sex: p.sex,
      birthYear: p.birthYear,
      matchedBy,
    };
  }

  async patients(search: string): Promise<PatientOptionDto[]> {
    const name = search.replace(/\s+/g, ' ').trim();
    if (name.length >= 2 && !/\d/.test(name)) {
      const byName = await this.prisma.patient.findMany({
        where: { displayName: { contains: name, mode: 'insensitive' } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { studies: { select: { receivedAt: true }, orderBy: { receivedAt: 'desc' } } },
      });
      return byName.map((p) => this.option(p, 'name'));
    }
    const digits = search.replace(/\D/g, '');
    const rows = await this.prisma.patient.findMany({
      where: digits ? { code: { contains: digits } } : {},
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { studies: { select: { receivedAt: true }, orderBy: { receivedAt: 'desc' } } },
    });
    const exact = normalizePatientCode(search);
    return rows
      .filter(
        (p) =>
          !digits ||
          p.code.slice(2).replace(/^0+/, '').startsWith(digits.replace(/^0+/, '')) ||
          p.code === exact,
      )
      .sort((a, b) => Number(b.code === exact) - Number(a.code === exact))
      .map((p) => this.option(p, 'code'));
  }

  private async quota(me: Session, ip: string | null): Promise<UploadQuota> {
    const since = new Date(Date.now() - HOUR_MS);
    const [user, byIp, studies] = await Promise.all([
      this.prisma.upload.count({ where: { userId: me.userId, createdAt: { gt: since } } }),
      ip ? this.prisma.upload.count({ where: { ip, createdAt: { gt: since } } }) : 0,
      this.prisma.study.count(),
    ]);
    return { user, ip: byIp, studies };
  }

  async upload(
    files: UploadedFileLike[],
    form: UploadFormDto,
    me: Session,
    ip: string | null,
  ): Promise<{ items: UploadItemResultDto[] }> {
    if (!files.length) throw new BadRequestException(apiError('UPLOAD_NO_FILES', 'Add at least one file'));
    if (files.length > MAX_FILES)
      throw new BadRequestException(
        apiError('UPLOAD_TOO_MANY_FILES', `At most ${MAX_FILES} files at once`, { max: MAX_FILES }),
      );
    const over = quotaError(files.length, await this.quota(me, ip), this.config);
    if (over) {
      await this.audit.record({
        action: 'upload_rate_limited',
        user: { id: me.userId, login: me.login },
        details: { code: over.code, files: files.length, ...over.params },
        ip,
      });
      throw new HttpException({ statusCode: 429, ...over }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const meta = parseUploadMeta(form);
    if (isApiErrorBody(meta)) throw new BadRequestException(meta);
    const resolved = await resolvePatient(this.patientStore, this.config.PATIENT_ID_SECRET, meta);
    if ('error' in resolved) throw new NotFoundException(resolved.error);
    const patient = resolved.patient;
    const device = form.device ?? 'desktop';
    const view = form.view && form.view !== 'auto' ? form.view : null;
    const results: UploadItemResultDto[] = [];
    const kinds = { jpeg: 0, png: 0 };
    for (const [index, f] of files.entries()) {
      const kind = sniffKind(f.buffer);
      if (!kind) {
        results.push({
          index,
          ok: false,
          upload: null,
          error: uploadError(
            formatUploadError('UPLOAD_UNSUPPORTED_TYPE', 'expected JPEG or PNG (the content is checked)'),
          ),
        });
        continue;
      }
      kinds[kind]++;
      try {
        const study = await this.intake.create({
          image: f.buffer,
          kind,
          patientId: patient.id,
          source: 'manual',
          viewPosition: view,
          studyDate: meta.studyDate,
          note: meta.note,
        });
        const row = await this.prisma.upload.create({
          data: {
            userId: me.userId,
            kind,
            device,
            sizeBytes: f.buffer.length,
            patientId: patient.id,
            studyId: study.id,
            viewPosition: view,
            ip,
          },
        });
        results.push({ index, ok: true, upload: await this.dto(row.id, me), error: null });
      } catch (e) {
        const msg = formatUploadError('UPLOAD_STORE_FAILED', (e as Error).message);
        this.log.warn(`Завантаження файлу ${index + 1}: ${msg}`);
        results.push({ index, ok: false, upload: null, error: uploadError(msg) });
      }
    }
    const stored = results.filter((r) => r.ok).length;
    await this.audit.record({
      action: 'study_uploaded',
      user: { id: me.userId, login: me.login },
      details: {
        files: files.length,
        stored,
        rejected: files.length - stored,
        kinds,
        device,
        patient: patient.code,
        newPatient: resolved.created,
        patientBy: meta.patientCode ? 'code' : 'name',
        view: view ?? 'auto',
        studyDate: Boolean(meta.studyDate),
        note: Boolean(meta.note),
        uploads: results.filter((r) => r.ok).map((r) => r.upload!.id),
      },
      ip,
    });
    return { items: results };
  }

  private readonly patientStore: PatientStore = {
    findByCode: (code) => this.prisma.patient.findUnique({ where: { code } }),
    findByHash: (idHash) => this.prisma.patient.findUnique({ where: { idHash } }),
    create: (data) => this.prisma.patient.create({ data: { ...data, opaqueId: newOpaqueId() } }),
    update: (id, data) => this.prisma.patient.update({ where: { id }, data }),
  };

  private async row(id: string, me: Session): Promise<UploadRow> {
    const u = await this.prisma.upload.findUnique({
      where: { id },
      include: { patient: true, study: { include: { analysis: true, image: true } } },
    });
    if (!u || (u.userId !== me.userId && !hasRole(me.roles, 'doctor'))) {
      throw new NotFoundException(apiError('UPLOAD_NOT_FOUND', 'Upload not found'));
    }
    return u;
  }

  toDto(u: UploadRow, withResults: boolean): UploadDto {
    const s = u.study;
    const warnings = ((s?.analysis?.inputWarnings ?? []) as unknown as InputWarning[]).map(warningReason);
    let stage: string;
    let stageReason: WarningReason | null = null;
    if (u.error) stage = 'error';
    else if (!s) stage = 'uploaded';
    else if (s.status === 'received' || s.status === 'analyzing') stage = 'analyzing';
    else if (s.status === 'failed') stage = 'failed';
    else if (s.unreliable) {
      stage = 'unreliable';
      stageReason = unreliableReason(warnings);
    } else if (s.status === 'reviewed') stage = 'reviewed';
    else stage = 'done';
    return {
      id: u.id,
      createdAt: u.createdAt,
      kind: u.kind,
      kindLabel: KIND_LABEL[u.kind],
      device: u.device,
      sizeBytes: u.sizeBytes,
      patientCode: u.patient.code,
      patientName: u.patient.displayName,
      studyId: s?.id ?? null,
      numberLabel: s ? studyLabel(s.number) : null,
      stage,
      stageReason,
      warnings,
      risk: withResults ? (s?.risk ?? null) : null,
      viewPosition: u.viewPosition,
      viewCode: viewInfo(u.viewPosition ?? s?.viewPosition, s?.analysis ?? null).code,
      error: u.error ? uploadError(u.error) : s?.status === 'failed' ? analysisError(s.error) : null,
    };
  }

  async dto(id: string, me: Session): Promise<UploadDto> {
    return this.toDto(await this.row(id, me), hasRole(me.roles, 'doctor'));
  }

  async mine(me: Session, q: { device?: 'desktop' | 'mobile'; limit: number }): Promise<UploadDto[]> {
    const rows = await this.prisma.upload.findMany({
      where: { userId: me.userId, ...(q.device ? { device: q.device } : {}) },
      include: { patient: true, study: { include: { analysis: true, image: true } } },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    });
    const doctor = hasRole(me.roles, 'doctor');
    return rows.map((r) => this.toDto(r, doctor));
  }

  async imageUrl(id: string, me: Session): Promise<string> {
    const u = await this.row(id, me);
    if (!u.study)
      throw new NotFoundException(apiError('UPLOAD_IMAGE_NOT_STORED', 'The image is not stored yet'));
    return this.objects.signedUrl(u.study.image.key);
  }
}
