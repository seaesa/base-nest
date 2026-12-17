import type { HttpStatus } from '@nestjs/common';
import type { z } from 'zod';

import type { Permission } from '@/common/auth/permissions';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/**
 * One HTTP operation: the single source for routing, input validation, response filtering
 * and the OpenAPI document. Paths use `:param`; OpenAPI shows them as `{param}`.
 */
export interface Route<
  Body extends z.ZodType = z.ZodType,
  Query extends z.ZodType = z.ZodType,
  Params extends z.ZodType = z.ZodType,
  Response extends z.ZodType | undefined = z.ZodType | undefined,
> {
  method: Method;
  path: string;
  /** The handler name; becomes the OpenAPI `operationId`, so it is unique API-wide. */
  operationId: string;
  tag: string;
  summary: string;
  status?: HttpStatus;
  /** `false` = no token needed. Default: a signed-in, active user. */
  auth?: false | 'signed-in' | 'verified';
  permission?: Permission;
  body?: Body;
  query?: Query;
  params?: Params;
  /** `undefined` = 204 No Content. The schema strips anything it does not list. */
  response?: Response;
  /** Documented only: the body is read by an interceptor (file uploads). */
  multipart?: Record<string, 'file' | 'string'>;
  /** Problem statuses this route answers beyond the ones every route documents. */
  errors?: readonly HttpStatus[];
}

export function defineRoute<
  Body extends z.ZodType = z.ZodType,
  Query extends z.ZodType = z.ZodType,
  Params extends z.ZodType = z.ZodType,
  Response extends z.ZodType | undefined = undefined,
>(route: Route<Body, Query, Params, Response>): Route<Body, Query, Params, Response> {
  return route;
}

/** The parsed input types a handler receives. */
export type BodyOf<R> = R extends Route<infer B, z.ZodType, z.ZodType, infer _> ? z.output<B> : never;
export type QueryOf<R> = R extends Route<z.ZodType, infer Q, z.ZodType, infer _> ? z.output<Q> : never;
export type ParamsOf<R> = R extends Route<z.ZodType, z.ZodType, infer P, infer _> ? z.output<P> : never;
/** What a handler returns; checked at compile time, filtered at run time. */
export type ResultOf<R> =
  R extends Route<z.ZodType, z.ZodType, z.ZodType, infer Res> ? (Res extends z.ZodType ? z.input<Res> : void) : never;
