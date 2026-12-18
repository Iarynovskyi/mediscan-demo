import 'reflect-metadata';

import { type INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module';
import { ApiErrorFilter } from './common/api-error';
import { proxyGate } from './common/proxy-gate';
import { APP_CONFIG, type AppConfig } from './config/config';
import { publicUrlWarning } from './config/public-url';

export function configureApp(app: INestApplication): void {
  const express = app.getHttpAdapter().getInstance() as { set(k: string, v: unknown): void };
  express.set('x-powered-by', false);
  app.use(proxyGate(app.get<AppConfig>(APP_CONFIG)));
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useGlobalFilters(new ApiErrorFilter());
  app.enableShutdownHooks();
  const doc = new DocumentBuilder()
    .setTitle('MediScan API')
    .setDescription(
      'Хмарне демо MediScan: робочий список рентгенограм, результати моделі, рецензія лікаря, PDF, журнал дій. ' +
        'Лише через веб-застосунок (підпис X-Proxy-Auth), крім GET /api/health(/deep). Усе, крім POST /api/auth/login, ' +
        'лише після входу (cookie ms_session); змінюючі ' +
        'запити із заголовком X-CSRF-Token. Не є медичним виробом: рішення приймає лікар.',
    )
    .setVersion('0.2.0')
    .addCookieAuth('ms_session')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const config = app.get<AppConfig>(APP_CONFIG);
  await app.listen(config.PORT);
  const log = new Logger('Bootstrap');
  log.log(`API: http://localhost:${config.PORT}/api, Swagger: /api/docs`);
  const warning = publicUrlWarning(config.PUBLIC_URL, process.env.RENDER_EXTERNAL_HOSTNAME);
  if (warning) log.warn(warning);
}

if (require.main === module) {
  void bootstrap();
}
