import { MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';

import { ROUTE_KEY } from '@/common/http/endpoint.decorator';
import { mountedRoutes } from '@/common/http/openapi';

import { AppModule } from './app.module';

/** Routes anyone may call without a token. Adding one here is a reviewed decision, not a default. */
const PUBLIC = [
  'forgot_password',
  'health_check',
  'live_check',
  'login',
  'logout',
  'refresh_token',
  'register',
  'resend_verification',
  'reset_password',
  'verify_email',
];

/** Infra endpoints outside the contract, served with plain Nest decorators. */
const OUTSIDE_CONTRACT = new Set(['MetricsController']);

function controllersOf(root: unknown, seen = new Set<unknown>()): Function[] {
  if (typeof root !== 'function' || seen.has(root)) return [];
  seen.add(root);
  const read = (key: string): unknown[] => {
    const found: unknown = Reflect.getMetadata(key, root);
    return Array.isArray(found) ? found : [];
  };
  const own = read(MODULE_METADATA.CONTROLLERS).filter((c): c is Function => typeof c === 'function');
  return [...own, ...read(MODULE_METADATA.IMPORTS).flatMap((child) => controllersOf(child, seen))];
}

describe('route access', () => {
  const routes = mountedRoutes(AppModule);

  it('opens only the reviewed public routes', () => {
    const open = routes.filter((route) => route.auth === false).map((route) => route.operationId);
    expect(open.toSorted()).toEqual(PUBLIC);
  });

  it('never asks a permission of a route anyone may call', () => {
    expect(routes.filter((route) => route.auth === false && route.permission).map((r) => r.operationId)).toEqual([]);
  });

  it('gives every operation a unique id', () => {
    const ids = routes.map((route) => route.operationId);
    expect(ids.length).toBe(new Set(ids).size);
  });

  // A handler without @Endpoint skips input parsing, response filtering and the OpenAPI document.
  it('declares every handler of a contract controller with @Endpoint', () => {
    const bare = controllersOf(AppModule)
      .filter((controller) => !OUTSIDE_CONTRACT.has(controller.name))
      .flatMap((controller) =>
        Object.getOwnPropertyNames(controller.prototype)
          .filter((name) => name !== 'constructor')
          .filter((name) => {
            const handler: unknown = Reflect.get(controller.prototype, name);
            return Reflect.getMetadata(PATH_METADATA, handler as object) !== undefined
              ? !Reflect.getMetadata(ROUTE_KEY, handler as object)
              : false;
          })
          .map((name) => `${controller.name}.${name}`),
      );
    expect(bare).toEqual([]);
  });
});
