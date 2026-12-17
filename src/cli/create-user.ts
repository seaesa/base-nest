import 'reflect-metadata';

import { parseArgs } from 'node:util';

import { NestFactory } from '@nestjs/core';

import { roleSchema } from '@/common/auth/permissions';
import { InfraModule } from '@/infra/infra.module';
import { UsersModule } from '@/modules/users/users.module';
import { emailSchema, passwordSchema } from '@/modules/users/users.schemas';
import { UsersService } from '@/modules/users/users.service';

/**
 * `pnpm user:create -- --email a@b.c --name "Ann" --role admin` with the password on stdin, so it
 * never lands in shell history. Opens a verified account; the first admin is made this way.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' }, role: { type: 'string', default: 'member' } },
  });
  const password = passwordSchema.parse((await readStdin()).trim());
  const app = await NestFactory.createApplicationContext(
    { module: CliModule, imports: [InfraModule, UsersModule] },
    { logger: ['error'] },
  );
  try {
    const users = app.get(UsersService);
    const user = await users.create({ email: emailSchema.parse(values.email), fullName: values.name ?? '', password });
    await users.markVerified(await users.setRole(user, roleSchema.parse(values.role)));
    process.stdout.write(`created ${user.email} (${values.role})\n`);
  } finally {
    await app.close();
  }
}

/** Root module of the CLI context; Nest needs a class to hang `imports` on. */
// oxlint-disable-next-line typescript/no-extraneous-class -- Nest module shell
class CliModule {}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

void main();
