import { PrismaPg } from '@prisma/adapter-pg';

import { resetDemoPasswords } from '../demo/demo-passwords';
import { PrismaClient } from '../generated/prisma/client';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Не задано DATABASE_URL');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    for (const r of await resetDemoPasswords(prisma, process.env)) {
      const label = {
        created: 'створено',
        reset: 'пароль скинуто',
        skipped: 'немає пароля в env, пропущено',
      };
      const sessions = r.sessionsClosed !== undefined ? `, закрито сесій: ${r.sessionsClosed}` : '';
      console.log(`${r.login}: ${label[r.result]}${sessions}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
