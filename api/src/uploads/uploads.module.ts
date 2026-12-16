import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';

import { APP_CONFIG, type AppConfig } from '../config/config';
import { DraftsService } from '../handoff/drafts.service';
import { CaptureController, DraftsController, HandoffController } from '../handoff/handoff.controller';
import { HandoffService } from '../handoff/handoff.service';
import { UploadErrorsFilter, UploadsController } from './uploads.controller';
import { MAX_FILES, UploadsService } from './uploads.service';

@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        limits: { fileSize: Math.round(config.MAX_UPLOAD_MB * 1024 * 1024), files: MAX_FILES, fields: 10 },
      }),
    }),
  ],
  controllers: [UploadsController, HandoffController, CaptureController, DraftsController],
  providers: [UploadsService, UploadErrorsFilter, HandoffService, DraftsService],
  exports: [HandoffService, DraftsService],
})
export class UploadsModule {}
