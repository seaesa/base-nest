import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { map, type Observable } from 'rxjs';
import type { z } from 'zod';

import { ROUTE_KEY } from './endpoint.decorator';
import type { Route } from './route';

/** A handler that breaks its own contract is a server bug (500), not a client error. */
function outgoing(schema: z.ZodType, result: unknown): unknown {
  const parsed = schema.safeParse(result);
  if (!parsed.success) throw new Error('Response does not match its contract', { cause: parsed.error });
  return parsed.data;
}

/**
 * Parses body, query and params with the route's schemas before the handler runs (a ZodError
 * becomes a 422), and passes the result through the response schema, which drops any field
 * the contract does not list.
 */
@Injectable()
export class ContractInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const route = this.reflector.get<Route | undefined>(ROUTE_KEY, context.getHandler());
    if (!route) return next.handle();
    const request = context.switchToHttp().getRequest<Request>();
    const parse = { reportInput: true } as const;
    if (route.body) request.body = route.body.parse(request.body ?? {}, parse);
    if (route.params) Object.assign(request.params, route.params.parse(request.params, parse));
    // Express 5 makes `req.query` a getter, so the parsed copy is defined over it.
    if (route.query) {
      Object.defineProperty(request, 'query', { value: route.query.parse(request.query, parse) });
    }
    const response = route.response;
    return next.handle().pipe(map((result) => (response ? outgoing(response, result) : undefined)));
  }
}
