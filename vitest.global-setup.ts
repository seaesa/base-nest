import { execFileSync } from 'node:child_process';

/** Brings the test database to the latest migration once per run. */
export function setup(): void {
  process.loadEnvFile('.env.test');
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { stdio: 'ignore' });
}
