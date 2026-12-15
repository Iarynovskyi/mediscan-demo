import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { SeedService } from '../demo/seed.service';

async function main(): Promise<void> {
  process.env.SEED_ON_START = 'false';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['log', 'warn', 'error'] });
  try {
    const seed = app.get(SeedService);
    const report = await seed.run();
    await seed.waitForAnalysis();
    console.log(JSON.stringify(report));
  } finally {
    await app.close();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
