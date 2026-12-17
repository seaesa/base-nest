import { existsSync } from 'node:fs';

import { defineConfig } from 'prisma/config';

// The Prisma CLI does not read .env itself; CI and containers pass real variables.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Empty is fine for `prisma generate` (image build, CI) which needs no database.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
