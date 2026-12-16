import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { cookieSecure, CurrentSession, setCaptureCookie } from '../auth/http';
import { CaptureOnly, Public, Roles } from '../auth/roles';
import type { Session } from '../auth/session.store';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { UploadFormDto, type UploadResultDto } from '../uploads/upload.dto';
import { UploadErrorsFilter } from '../uploads/uploads.controller';
import type { UploadedFileLike } from '../uploads/uploads.service';
import { type DraftDto, DraftsService } from './drafts.service';
import { HandoffService, type HandoffStatusDto } from './handoff.service';

const ip = (req: Request) => req.ip ?? null;

@ApiTags('handoff')
@Roles('technician', 'doctor')
@Controller('handoff')
export class HandoffController {
  constructor(
    private readonly handoff: HandoffService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Одноразовий код для QR (120 с): телефон стає камерою цього користувача',
    description: 'Не більше 3 активних кодів і 10 на годину. У БД лише sha256 коду.',
  })
  create(@CurrentSession() s: Session, @Req() req: Request) {
    return this.handoff.create(s, ip(req));
  }

  @Get('devices')
  @ApiOperation({ summary: 'Підключені телефони' })
  devices(@CurrentSession() s: Session): Promise<HandoffStatusDto[]> {
    return this.handoff.devices(s);
  }

  @Delete('devices/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Відключити телефон: його сесія закривається одразу' })
  async disconnect(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() s: Session,
    @Req() req: Request,
  ): Promise<void> {
    await this.handoff.disconnect(id, s, ip(req));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Стан коду: waiting / connected / disconnected / expired' })
  status(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() s: Session): Promise<HandoffStatusDto> {
    return this.handoff.status(id, s);
  }

  @Public()
  @Post('redeem')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Телефон обмінює код на сесію «лише надсилання знімків» (30 хв, максимум 2 год)',
    description: 'Код одноразовий. Будь-яка невдача: 400 HANDOFF_INVALID без подробиць.',
  })
  @ApiBody({ schema: { type: 'object', properties: { token: { type: 'string' } } } })
  async redeem(
    @Body('token') token: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ login: string; csrfToken: string; expiresAt: number }> {
    const { token: sessionToken, session } = await this.handoff.redeem(
      token,
      ip(req),
      req.headers['user-agent'],
    );
    setCaptureCookie(res, sessionToken, cookieSecure(req, this.config));
    res.setHeader('Cache-Control', 'no-store');
    return {
      login: session.login,
      csrfToken: session.csrf,
      expiresAt: Math.min(session.idleExpiresAt, session.absoluteExpiresAt),
    };
  }
}

@ApiTags('handoff')
@Controller('capture')
export class CaptureController {
  constructor(private readonly drafts: DraftsService) {}

  @CaptureOnly()
  @Get('me')
  @ApiOperation({ summary: 'Телефон-камера: чий, до коли, скільки фото надіслано' })
  async me(
    @CurrentSession() s: Session,
  ): Promise<{ login: string; csrfToken: string; expiresAt: number; sent: number }> {
    return {
      login: s.login,
      csrfToken: s.csrf,
      expiresAt: Math.min(s.idleExpiresAt, s.absoluteExpiresAt),
      sent: await this.drafts.sentBy(s),
    };
  }

  @CaptureOnly()
  @Post('photos')
  @UseFilters(UploadErrorsFilter)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Телефон-камера: фото як чернетка (без аналізу), дані заповнюються на комп’ютері',
  })
  photo(
    @UploadedFile() file: UploadedFileLike | undefined,
    @CurrentSession() s: Session,
    @Req() req: Request,
  ): Promise<DraftDto> {
    return this.drafts.fromPhone(file, s, ip(req));
  }
}

@ApiTags('handoff')
@Roles('technician', 'doctor')
@Controller('drafts')
export class DraftsController {
  constructor(private readonly drafts: DraftsService) {}

  @Get()
  @ApiOperation({ summary: 'Фото з телефона, що чекають даних пацієнта (24 год)' })
  mine(@CurrentSession() s: Session): Promise<DraftDto[]> {
    return this.drafts.mine(s);
  }

  @Get(':id/image')
  @ApiOperation({ summary: 'Фото-чернетка (байти з того ж домену, щоб повернути його на комп’ютері)' })
  async image(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() s: Session,
    @Res() res: Response,
  ): Promise<void> {
    const { body, contentType } = await this.drafts.image(id, s);
    res.setHeader('Cache-Control', 'private, no-store');
    res.type(contentType).send(body);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @UseFilters(UploadErrorsFilter)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Відправити фото з телефона на аналіз з даними пацієнта',
    description: 'file необов’язковий: повернуте на комп’ютері фото. Після успіху чернетка видаляється.',
  })
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedFileLike | undefined,
    @Body() form: UploadFormDto,
    @CurrentSession() s: Session,
    @Req() req: Request,
  ): Promise<UploadResultDto> {
    return this.drafts.submit(id, form, file, s, ip(req));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Прибрати фото з телефона без відправлення' })
  async discard(@Param('id', ParseUUIDPipe) id: string, @CurrentSession() s: Session): Promise<void> {
    await this.drafts.discard(id, s);
  }
}
