import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';

import { CurrentSession } from '../auth/http';
import { hasRole } from '../auth/roles';
import type { Session } from '../auth/session.store';
import { type ChangesDto, ChangesService } from './changes.service';

@ApiTags('changes')
@Controller('changes')
export class ChangesController {
  constructor(private readonly changes: ChangesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Зміни досліджень з моменту since (замість SSE): опитувати кожні 3 с, передаючи now з попередньої відповіді',
    description:
      'changes: дослідження, змінені після since (статус, ризик, critical: критичні стани для сигналу лікарю). ' +
      'removed: дослідження видалялись (оновити список). drafts: нові фото з телефона цього користувача. Для ролей без «лікаря» risk і critical = null. Вікно ≤ 10 хв.',
  })
  @ApiQuery({ name: 'since', required: false, description: 'ISO-час, поле now попередньої відповіді' })
  get(@Query('since') since: string | undefined, @CurrentSession() s: Session): Promise<ChangesDto> {
    return this.changes.since(since, hasRole(s.roles, 'doctor'), s.userId);
  }
}
