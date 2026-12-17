import { applyDecorators, Delete, Get, HttpCode, HttpStatus, Patch, Post, Put, SetMetadata } from '@nestjs/common';

import type { Route } from './route';

export const ROUTE_KEY = 'app:route';

const METHODS = { GET: Get, POST: Post, PATCH: Patch, PUT: Put, DELETE: Delete } as const;

/** Mounts a handler from its `Route`: method, path, status code, auth and contract checks. */
export function Endpoint(route: Route): MethodDecorator {
  const status = route.status ?? (route.response ? HttpStatus.OK : HttpStatus.NO_CONTENT);
  return applyDecorators(METHODS[route.method](route.path), HttpCode(status), SetMetadata(ROUTE_KEY, route));
}
