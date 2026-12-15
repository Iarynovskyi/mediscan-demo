import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

import type { InputWarning } from '../common/types';

const empty = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export class UploadFormDto {
  @ApiPropertyOptional({ description: 'Номер пацієнта в системі (П-0042)' })
  @IsOptional()
  @Transform(empty)
  @IsString()
  @MaxLength(20)
  patientCode?: string;

  @ApiPropertyOptional({
    description:
      'ПІБ або інший ідентифікатор пацієнта. Не зберігається: лише HMAC (PATIENT_ID_SECRET), щоб наступного разу ' +
      'знайти того самого пацієнта. Потрібне patientCode або patientName',
  })
  @IsOptional()
  @Transform(empty)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  patientName?: string;

  @ApiPropertyOptional({ enum: ['F', 'M'] })
  @IsOptional()
  @Transform(empty)
  @IsIn(['F', 'M'])
  sex?: 'F' | 'M';

  @ApiPropertyOptional({ example: 1961 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === undefined ? undefined : Number(value),
  )
  @IsInt()
  @Min(1900)
  @Max(2100)
  birthYear?: number;

  @ApiPropertyOptional({ example: '2026-12-16', description: 'дата знімка (YYYY-MM-DD), не в майбутньому' })
  @IsOptional()
  @Transform(empty)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'UPLOAD_BAD_STUDY_DATE: YYYY-MM-DD' })
  studyDate?: string;

  @ApiPropertyOptional({ description: 'примітка до дослідження, до 500 символів' })
  @IsOptional()
  @Transform(empty)
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({
    enum: ['auto', 'PA', 'AP'],
    description: 'Проєкція знімка, auto визначає автоматично',
  })
  @IsOptional()
  @Transform(empty)
  @IsIn(['auto', 'PA', 'AP'])
  view?: 'auto' | 'PA' | 'AP';

  @ApiPropertyOptional({ enum: ['desktop', 'mobile'] })
  @IsOptional()
  @Transform(empty)
  @IsIn(['desktop', 'mobile'])
  device?: 'desktop' | 'mobile';
}

export class UploadsQueryDto {
  @ApiPropertyOptional({ enum: ['desktop', 'mobile'] })
  @IsOptional()
  @IsIn(['desktop', 'mobile'])
  device?: 'desktop' | 'mobile';

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 30;
}

export class PatientsQueryDto {
  @ApiPropertyOptional({ description: 'Початок номера: «П-01», «0187», «187»' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[\sПпPp№-]*\d*$/, { message: 'UPLOAD_BAD_PATIENT_CODE: patient number is P- and digits' })
  search?: string;
}

export class PatientLookupDto {
  @ApiProperty({
    description: 'ПІБ: точний збіг через HMAC; у тілі запиту, щоб не потрапляло в URL і журнали',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;
}

export class PatientOptionDto {
  @ApiProperty() code!: string;
  @ApiPropertyOptional() name!: string | null;
  @ApiProperty({ description: 'досліджень у системі' }) studies!: number;
  @ApiPropertyOptional() lastStudyAt!: Date | null;
  @ApiPropertyOptional({ enum: ['F', 'M'] }) sex!: string | null;
  @ApiPropertyOptional() birthYear!: number | null;
  @ApiProperty({ enum: ['code', 'name'] }) matchedBy!: 'code' | 'name';
}

export class UploadWarningDto {
  @ApiProperty() code!: string;
  @ApiProperty() severity!: string;
  @ApiProperty() message!: string;
}

export class UploadDto {
  @ApiProperty() id!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ enum: ['jpeg', 'png'] }) kind!: string;
  @ApiProperty({ description: 'JPEG / PNG' }) kindLabel!: string;
  @ApiProperty({ enum: ['desktop', 'mobile'] }) device!: string;
  @ApiProperty() sizeBytes!: number;
  @ApiProperty() patientCode!: string;
  @ApiPropertyOptional() patientName!: string | null;
  @ApiPropertyOptional() studyId!: string | null;
  @ApiPropertyOptional() numberLabel!: string | null;
  @ApiProperty({ enum: ['uploaded', 'analyzing', 'done', 'unreliable', 'failed', 'reviewed', 'error'] })
  stage!: string;
  @ApiPropertyOptional({
    description:
      'причина ненадійності для рядка списку: code (попередження моделі), params (числа), message (текст моделі)',
  })
  stageReason!: { code: string; severity: string; params: Record<string, string>; message: string } | null;
  @ApiProperty({ type: [UploadWarningDto], description: 'попередження про якість знімка' })
  warnings!: InputWarning[];
  @ApiPropertyOptional({ description: 'лише для лікаря' }) risk!: string | null;
  @ApiPropertyOptional() viewPosition!: string | null;
  @ApiProperty({
    description: 'код підпису проєкції (common/view.ts): PA / AP з вибору, frontal_auto, unknown',
  })
  viewCode!: string;
  @ApiPropertyOptional({ description: 'помилка: code (UPLOAD_* / ANALYSIS_*) і detail (англійською)' })
  error!: { code: string; detail: string } | null;
}

export class UploadItemResultDto {
  @ApiProperty({ description: 'номер файлу в запиті (0…)' }) index!: number;
  @ApiProperty() ok!: boolean;
  @ApiPropertyOptional({ type: UploadDto }) upload!: UploadDto | null;
  @ApiPropertyOptional({ description: 'чому файл не прийнято: code (UPLOAD_*) і detail' })
  error!: { code: string; detail: string } | null;
}

export class UploadResultDto {
  @ApiProperty({ type: [UploadItemResultDto] }) items!: UploadItemResultDto[];
}

export class UploadConfigDto {
  @ApiProperty({ description: 'адреса мобільної сторінки для QR-коду' })
  mobileUrl!: string;
  @ApiProperty({ description: 'чи відкриється адреса з телефона (не localhost)' })
  mobileReachable!: boolean;
  @ApiProperty({ description: 'HTTPS (без нього камера й вхід з телефона не працюють)' })
  https!: boolean;
  @ApiProperty() maxUploadMb!: number;
  @ApiProperty({ description: 'завантажень на користувача за годину' })
  uploadsPerHour!: number;
  @ApiProperty({ description: 'скільки ще можна завантажити цієї години' })
  uploadsLeft!: number;
  @ApiProperty({ description: 'днів до автоматичного видалення завантажених знімків' })
  retentionDays!: number;
}
