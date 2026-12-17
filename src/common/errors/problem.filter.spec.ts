import type { ArgumentsHost } from '@nestjs/common';
import { BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import { MulterError } from 'multer';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { Prisma } from '@/generated/prisma/client';

import { ProblemFilter } from './problem.filter';

function answer(exception: unknown): { status: number; body: Record<string, unknown> } {
  const sent = { status: 0, body: {} as Record<string, unknown> };
  const response = {
    status: (status: number) => ((sent.status = status), response),
    set: () => response,
    type: () => response,
    send: (text: string) => ((sent.body = JSON.parse(text)), response),
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ originalUrl: '/x?q=1', app: { router: { stack: [] } } }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  new ProblemFilter().catch(exception, host);
  return sent;
}

const prismaError = (code: string) => new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: 'x' });

describe('ProblemFilter', () => {
  beforeAll(() => Logger.overrideLogger(false));
  it.each([
    [z.object({ a: z.string() }).safeParse({}).error, 422, 'validation_error'],
    [new MulterError('LIMIT_FILE_SIZE'), 413, 'file_too_large'],
    [new MulterError('LIMIT_UNEXPECTED_FILE'), 400, 'bad_request'],
    [prismaError('P2002'), 409, 'conflict'],
    [prismaError('P2025'), 404, 'not_found'],
    [prismaError('P1001'), 500, 'internal_error'],
    [new BadRequestException(), 400, 'bad_request'],
    [new InternalServerErrorException('secret detail'), 500, 'internal_error'],
    [new Error('secret detail'), 500, 'internal_error'],
  ])('maps %s', (exception, status, code) => {
    const sent = answer(exception);
    expect(sent.status).toBe(status);
    expect(sent.body).toMatchObject({ status, code, instance: '/x' });
    expect(JSON.stringify(sent.body)).not.toContain('secret detail');
  });
});
