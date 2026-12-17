import { METHODS, STATUS_CODES } from 'node:http';

import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';

import { Prisma } from '@/generated/prisma/client';

import { AppException } from './app.exception';
import type { ErrorCode, FieldError, Problem } from './error-code';
import { fieldErrorsOf } from './zod-field-errors';

const PROBLEM_JSON = 'application/problem+json';

interface Failure {
  status: number;
  code: ErrorCode;
  detail: string;
  errors?: FieldError[];
  headers?: Record<string, string>;
}

const PRISMA_STATUS: Record<string, Failure> = {
  P2002: { status: HttpStatus.CONFLICT, code: 'conflict', detail: 'Already exists' },
  P2025: { status: HttpStatus.NOT_FOUND, code: 'not_found', detail: 'Not found' },
};

const HTTP_CODES: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: 'bad_request',
  [HttpStatus.UNAUTHORIZED]: 'unauthorized',
  [HttpStatus.FORBIDDEN]: 'forbidden',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.CONFLICT]: 'conflict',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'file_too_large',
  [HttpStatus.TOO_MANY_REQUESTS]: 'rate_limited',
};

/** Every error leaves as RFC 9457 problem details; a 5xx never carries internals. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const path = pathOf(request);
    const failure = methodNotAllowed(exception, path, request.app.router.stack) ?? failureOf(exception);
    if (failure.status >= SERVER_ERROR) {
      this.logger.error(exception);
    }
    const body: Problem = {
      type: 'about:blank',
      title: STATUS_CODES[failure.status] ?? 'Error',
      status: failure.status,
      detail: failure.detail,
      instance: path,
      code: failure.code,
      ...(failure.errors ? { errors: failure.errors } : {}),
      ...(typeof request.id === 'string' ? { requestId: request.id } : {}),
    };
    response
      .status(failure.status)
      .set(failure.headers ?? {})
      .type(PROBLEM_JSON)
      .send(JSON.stringify(body));
  }
}

/**
 * Express answers a known path with an unlisted method as "not found"; the route table says the
 * path exists, so the answer is 405 with the methods it does take (RFC 9110 §15.5.6).
 */
function methodNotAllowed(exception: unknown, path: string, stack: readonly unknown[]): Failure | undefined {
  if (!(exception instanceof HttpException) || exception.getStatus() !== NOT_FOUND) return undefined;
  if (exception instanceof AppException) return undefined;
  const methods = new Set<string>();
  for (const layer of stack) {
    if (!isRouteLayer(layer) || !layer.match(path)) continue;
    for (const method of takenBy(layer)) methods.add(method.toUpperCase());
  }
  if (methods.size === 0) return undefined;
  if (methods.has('GET')) methods.add('HEAD');
  return {
    status: HttpStatus.METHOD_NOT_ALLOWED,
    code: 'http_error', // the same code base-python's 405 carries
    detail: 'This path does not take that method.',
    headers: { Allow: [...methods].toSorted().join(', ') },
  };
}

interface RouteLayer {
  route: { methods: Record<string, boolean> };
  match: (path: string) => unknown;
}

/** A route taking every method is a catch-all (Nest's 404 handler), not the path's own. */
function takenBy(layer: RouteLayer): string[] {
  const taken = Object.keys(layer.route.methods);
  return taken.length >= METHODS.length ? [] : taken;
}

function isRouteLayer(layer: unknown): layer is RouteLayer {
  return typeof layer === 'object' && layer !== null && 'route' in layer && 'match' in layer && Boolean(layer.route);
}

/** The full request path: `request.path` drops the prefix a mounted handler (Nest's 404) sits under. */
const pathOf = (request: Request): string => new URL(request.originalUrl, 'http://local').pathname;

const NOT_FOUND: number = HttpStatus.NOT_FOUND;

/** Widened so a plain number compares with it without mixing enum types. */
const SERVER_ERROR: number = HttpStatus.INTERNAL_SERVER_ERROR;
const INTERNAL: Failure = { status: SERVER_ERROR, code: 'internal_error', detail: 'Internal server error' };

function failureOf(exception: unknown): Failure {
  if (exception instanceof AppException) return appFailure(exception);
  if (exception instanceof ZodError) {
    return {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'validation_error',
      detail: 'Request validation failed',
      errors: fieldErrorsOf(exception),
    };
  }
  if (exception instanceof MulterError) {
    return exception.code === 'LIMIT_FILE_SIZE'
      ? { status: HttpStatus.PAYLOAD_TOO_LARGE, code: 'file_too_large', detail: 'File too large' }
      : { status: HttpStatus.BAD_REQUEST, code: 'bad_request', detail: exception.message };
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) return PRISMA_STATUS[exception.code] ?? INTERNAL;
  if (exception instanceof HttpException) return httpFailure(exception);
  return INTERNAL;
}

function appFailure(exception: AppException): Failure {
  return {
    status: exception.status,
    code: exception.code,
    detail: exception.message,
    ...(exception.errors ? { errors: exception.errors } : {}),
    ...(exception.headers ? { headers: exception.headers } : {}),
  };
}

/** Nest's own 4xx keep their status; a 5xx is reported as a plain internal error. */
function httpFailure(exception: HttpException): Failure {
  const status = exception.getStatus();
  if (status >= SERVER_ERROR) return INTERNAL;
  return { status, code: HTTP_CODES[status] ?? 'http_error', detail: exception.message };
}
