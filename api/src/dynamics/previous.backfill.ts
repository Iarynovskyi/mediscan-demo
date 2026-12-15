import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { PreviousLinker } from './relink';

@Injectable()
export class PreviousBackfill implements OnApplicationBootstrap {
  private readonly log = new Logger(PreviousBackfill.name);

  constructor(private readonly linker: PreviousLinker) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const changed = await this.linker.relinkAll();
      if (changed) this.log.log(`Попередній знімок для динаміки: виправлено ${changed}`);
    } catch (e) {
      this.log.warn(`Перерахунок попередніх знімків не вдався: ${(e as Error).message}`);
    }
  }
}
