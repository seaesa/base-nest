import { describe, expect, it } from 'vitest';

import { AppModule } from './app.module';
import { WorkerModule } from './worker/worker.module';

type Ref = { forwardRef?: () => unknown } | { module?: unknown } | object;

interface Wiring {
  providers: Set<unknown>;
  controllers: Set<unknown>;
}

/** A class or a `forwardRef(() => Class)`; anything else (a value or factory provider) has no class to check. */
function classOf(ref: unknown): unknown {
  if (typeof ref === 'function') return ref;
  if (ref && typeof ref === 'object') {
    if ('forwardRef' in ref && typeof ref.forwardRef === 'function') return ref.forwardRef();
    if ('useClass' in ref) return ref.useClass;
  }
  return undefined;
}

function list(target: unknown, key: string): unknown[] {
  if (typeof target !== 'function') return [];
  const found: unknown = Reflect.getMetadata(key, target);
  return Array.isArray(found) ? found : [];
}

interface DynamicModule {
  module: unknown;
  providers?: unknown[];
  imports?: Ref[];
}

const isDynamic = (ref: Ref): ref is DynamicModule => typeof ref === 'object' && 'module' in ref;

/** A module's own metadata plus whatever a `forRoot()`-style dynamic module adds to it. */
function partsOf(ref: Ref) {
  const dynamic = isDynamic(ref) ? ref : undefined;
  const module = dynamic ? dynamic.module : classOf(ref);
  return {
    module,
    providers: [...list(module, 'providers'), ...(dynamic?.providers ?? [])],
    controllers: list(module, 'controllers'),
    imports: [...list(module, 'imports'), ...(dynamic?.imports ?? [])] as Ref[],
  };
}

/** Every provider and controller reachable from the root module, through static and dynamic imports. */
function collect(root: unknown): Wiring {
  const wiring: Wiring = { providers: new Set(), controllers: new Set() };
  const seen = new Set<unknown>();
  const visit = (ref: Ref) => {
    const parts = partsOf(ref);
    if (!parts.module || seen.has(parts.module)) return;
    seen.add(parts.module);
    for (const provided of parts.providers.map(classOf)) {
      if (provided) wiring.providers.add(provided);
    }
    for (const controller of parts.controllers) wiring.controllers.add(controller);
    for (const imported of parts.imports) visit(imported);
  };
  visit(root as Ref);
  return wiring;
}

const nameOf = (target: unknown) => (target as { name?: string }).name ?? String(target);

describe.each([
  ['AppModule', AppModule],
  ['WorkerModule', WorkerModule],
])('%s wiring', (_name, root) => {
  const { providers, controllers } = collect(root);

  // An undecorated class gets no emitted constructor types, so Nest injects
  // undefined and the first call fails at runtime instead of at boot.
  it('decorates every provider that takes constructor arguments', () => {
    const missing = [...providers].filter(
      (p) =>
        typeof p === 'function' &&
        p.length > 0 &&
        !Reflect.getMetadata('design:paramtypes', p) &&
        !Reflect.getMetadata('self:paramtypes', p),
    );
    expect(missing.map(nameOf)).toEqual([]);
  });

  it('marks every controller @Controller()', () => {
    const missing = [...controllers].filter((c) => !Reflect.getMetadata('__controller__', c as object));
    expect(missing.map(nameOf)).toEqual([]);
  });

  it('finds the wiring it checks', () => {
    expect(providers.size).toBeGreaterThan(0);
  });
});
