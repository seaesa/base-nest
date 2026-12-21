import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { AppConfig } from '@/config/app-config';
import { type Prisma, PrismaClient } from '@/generated/prisma/client';

/** Secrets no query returns unless it asks with `omit: { field: false }`. */
// shortcut: Prisma 7 types a $transaction client without this omit, so read the hash only via an explicit opt-in; revisit when Prisma carries omit into transactions.
const OMIT = { user: { hashedPassword: true } } as const satisfies Prisma.GlobalOmitConfig;

@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions & { omit: typeof OMIT }>
  implements OnModuleDestroy
{
  constructor(config: AppConfig) {
    super({ adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL') }), omit: OMIT });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
