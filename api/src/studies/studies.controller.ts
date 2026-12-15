import { Controller, Get, Param, ParseUUIDPipe, Query, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiProduces, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { CurrentSession } from '../auth/http';
import { hasRole, Roles } from '../auth/roles';
import type { Session } from '../auth/session.store';

import {
  HeatmapQueryDto,
  ReportPdfQueryDto,
  StudiesQueryDto,
  StudiesSummaryDto,
  StudyDetailDto,
  StudyListDto,
} from './dto';
import { type PdfKind, ReportPdfService } from '../report/report-pdf.service';
import { ReviewsService } from '../reviews/reviews.service';
import { StudiesService } from './studies.service';

function redirect(res: Response, url: string): void {
  res.setHeader('Cache-Control', 'private, no-store');
  res.redirect(302, url);
}

@ApiTags('studies')
@Controller('studies')
export class StudiesController {
  constructor(
    private readonly studies: StudiesService,
    private readonly reviews: ReviewsService,
    private readonly pdf: ReportPdfService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Робочий список',
    description:
      'Сортування: нові / в обробці, далі за ризиком (першочергово → переглянути → можна відкласти), потім за часом.',
  })
  @ApiOkResponse({ type: StudyListDto })
  list(@Query() q: StudiesQueryDto, @CurrentSession() s: Session): Promise<StudyListDto> {
    return this.studies.list(q, hasRole(s.roles, 'doctor'));
  }

  @Get('summary')
  @ApiOperation({ summary: 'Лічильники для робочого списку: черги, ризики, в обробці, за 24 год' })
  @ApiOkResponse({ type: StudiesSummaryDto })
  summary(@CurrentSession() s: Session): Promise<StudiesSummaryDto> {
    return this.studies.summary(hasRole(s.roles, 'doctor'));
  }

  @Roles('doctor')
  @Get(':id')
  @ApiOperation({ summary: 'Дослідження: аналіз, висновок UA, текст моделі, попередній знімок, динаміка' })
  @ApiOkResponse({ type: StudyDetailDto })
  async detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() s: Session,
  ): Promise<StudyDetailDto> {
    const d = await this.studies.detail(id, s.locale);
    return { ...d, review: await this.reviews.get(id, s) };
  }

  @Roles('doctor')
  @Get(':id/image')
  @ApiOperation({ summary: 'Знімок (PNG / JPEG як завантажено): 302 на підписане посилання B2 (5 хв)' })
  async image(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    redirect(res, await this.studies.imageUrl(id));
  }

  @Roles('doctor')
  @Get(':id/heatmap')
  @ApiOperation({
    summary: 'Маска Grad-CAM для стану (сіра PNG 0..255 у розмірі /image): 302 на підписане посилання',
    description:
      'Якщо маски ще немає, її рахує HF Space (до 2 хв на холодному старті). 503: модель недоступна.',
  })
  @ApiParam({ name: 'id' })
  @ApiQuery({ name: 'class', type: Number, description: 'id стану 0..13' })
  async heatmap(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: HeatmapQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    redirect(res, await this.studies.heatmapUrl(id, q.class));
  }

  @Roles('doctor')
  @Get(':id/report.pdf')
  @ApiOperation({
    summary: 'PDF-звіт підтвердженого дослідження (лише лікар); експорт пишеться в журнал дій',
    description: 'Копія PDF зберігається в B2. heatmap: додати теплову карту стану.',
  })
  @ApiProduces('application/pdf')
  async reportPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: ReportPdfQueryDto,
    @CurrentSession() s: Session,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.sendPdf(id, q, s, req, res, 'confirmed');
  }

  @Roles('doctor')
  @Get(':id/system-report.pdf')
  @ApiOperation({
    summary: 'PDF-звіт системи для непідтвердженого дослідження (лише лікар); експорт пишеться в журнал дій',
    description:
      'Той самий макет без висновку лікаря: червона плашка й водяний знак «Результат системи, не підтверджено лікарем». ' +
      '409: висновок уже підтверджено або аналізу немає. heatmap: стан для теплової карти (інакше головна знахідка).',
  })
  @ApiProduces('application/pdf')
  async systemReportPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: ReportPdfQueryDto,
    @CurrentSession() s: Session,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.sendPdf(id, q, s, req, res, 'system');
  }

  private async sendPdf(
    id: string,
    q: ReportPdfQueryDto,
    s: Session,
    req: Request,
    res: Response,
    kind: PdfKind,
  ): Promise<void> {
    const r = await this.pdf.build(
      id,
      q.heatmap ?? null,
      { id: s.userId, login: s.login },
      req.ip ?? null,
      q.lang ?? s.locale,
      kind,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${r.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Report-Id', r.reportId);
    res.end(r.buffer);
  }
}
