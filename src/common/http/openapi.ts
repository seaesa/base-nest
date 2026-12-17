import { HttpStatus, type Type } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { z } from 'zod';

import { problemSchema } from '@/common/errors/error-code';

import { ROUTE_KEY } from './endpoint.decorator';
import type { Route } from './route';

type Json = Record<string, unknown>;

/** Dates leave as RFC 3339 strings (`Date.toJSON`), so that is what the document says. */
function dateAsString(context: { zodSchema: z.core.$ZodTypes; jsonSchema: z.core.JSONSchema.BaseSchema }): void {
  if (context.zodSchema._zod.def.type === 'date') {
    context.jsonSchema.type = 'string';
    context.jsonSchema.format = 'date-time';
  }
  // zod checks an email with its own pattern; `format: email` would let a client refuse what the API accepts.
  if (context.jsonSchema.format === 'email' && context.jsonSchema.pattern !== undefined)
    delete context.jsonSchema.format;
}

const REF_PREFIX = '#/components/schemas/';
const ERROR_STATUSES = ['400', '401', '403', '404', '409', '422', '429'] as const;

/**
 * Every route mounted under `root`, read from module and `@Endpoint` metadata without starting the
 * app, so the document can be exported with no database or Redis around.
 */
export function mountedRoutes(root: Type): Route[] {
  const seen = new Set<unknown>();
  const routes: Route[] = [];
  const visit = (entry: unknown): void => {
    const module = typeof entry === 'object' && entry !== null && 'module' in entry ? entry.module : entry;
    if (typeof module !== 'function' || seen.has(module)) return;
    seen.add(module);
    for (const controller of metadataList(module, MODULE_METADATA.CONTROLLERS)) routes.push(...routesOf(controller));
    for (const child of metadataList(module, MODULE_METADATA.IMPORTS)) visit(child);
  };
  visit(root);
  return routes;
}

function routesOf(controller: unknown): Route[] {
  if (typeof controller !== 'function') return [];
  const prototype: unknown = controller.prototype;
  if (typeof prototype !== 'object' || prototype === null) return [];
  return Object.getOwnPropertyNames(prototype).flatMap((name) => {
    const route: unknown = Reflect.getMetadata(ROUTE_KEY, Reflect.get(prototype, name));
    return isRoute(route) ? [route] : [];
  });
}

/** `@Endpoint` is the only writer of ROUTE_KEY, so a value with a method and path is a Route. */
function isRoute(value: unknown): value is Route {
  return typeof value === 'object' && value !== null && 'method' in value && 'path' in value;
}

function metadataList(target: object, key: string): unknown[] {
  const value: unknown = Reflect.getMetadata(key, target);
  return Array.isArray(value) ? value : [];
}

/** The OpenAPI 3.1 document, built from the same zod schemas that validate requests. */
export function buildOpenApi(routes: Route[], info: { title: string; version: string; prefix: string }): Json {
  const components: Record<string, unknown> = {};
  const schemaOf = (schema: z.ZodType, io: 'input' | 'output'): unknown => {
    const {
      $defs,
      $schema: _drop,
      ...root
    } = z.toJSONSchema(schema, { io, unrepresentable: 'any', override: dateAsString });
    Object.assign(components, $defs ?? {});
    return root;
  };
  const problem = schemaOf(problemSchema, 'output');
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of [...routes].toSorted((a, b) => a.path.localeCompare(b.path))) {
    const path = `${info.prefix}/${route.path}`.replaceAll(/:(\w+)/g, '{$1}').replace(/\/$/, '');
    paths[path] ??= {};
    paths[path][route.method.toLowerCase()] = operationOf(route, schemaOf, problem);
  }
  const document = {
    openapi: '3.1.0',
    info: { title: info.title, version: info.version },
    paths,
    components: {
      schemas: components,
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
  };
  const linked: unknown = JSON.parse(JSON.stringify(document).replaceAll('#/$defs/', REF_PREFIX));
  return isJson(linked) ? linked : document;
}

function operationOf(
  route: Route,
  schemaOf: (schema: z.ZodType, io: 'input' | 'output') => unknown,
  problem: unknown,
): Json {
  const success = route.status ?? (route.response ? HttpStatus.OK : HttpStatus.NO_CONTENT);
  const errors = Object.fromEntries(
    [...ERROR_STATUSES, ...(route.errors ?? []).map(String)].map((status) => [
      status,
      { description: 'Problem details', content: { 'application/problem+json': { schema: problem } } },
    ]),
  );
  return {
    operationId: route.operationId,
    tags: [route.tag],
    summary: route.summary,
    ...(route.auth === false ? { security: [] } : { security: [{ bearer: [] }] }),
    parameters: [...parametersOf(route.params, 'path', schemaOf), ...parametersOf(route.query, 'query', schemaOf)],
    ...requestBodyOf(route, schemaOf),
    responses: {
      [success]: route.response
        ? { description: 'OK', content: { 'application/json': { schema: schemaOf(route.response, 'output') } } }
        : { description: 'No content' },
      ...errors,
    },
  };
}

function parametersOf(
  schema: z.ZodType | undefined,
  where: 'path' | 'query',
  schemaOf: (schema: z.ZodType, io: 'input' | 'output') => unknown,
): Json[] {
  if (!(schema instanceof z.ZodObject)) return [];
  const shape: Record<string, z.ZodType> = schema.shape;
  return Object.entries(shape).map(([name, field]) => ({
    name,
    in: where,
    required: where === 'path' || !field.isOptional(),
    schema: schemaOf(field, 'input'),
  }));
}

function requestBodyOf(route: Route, schemaOf: (schema: z.ZodType, io: 'input' | 'output') => unknown): Json {
  if (route.multipart) {
    const properties = Object.fromEntries(
      Object.entries(route.multipart).map(([name, kind]) => [
        name,
        kind === 'file' ? { type: 'string', format: 'binary' } : { type: 'string' },
      ]),
    );
    const schema = { type: 'object', properties, required: Object.keys(properties) };
    return { requestBody: { required: true, content: { 'multipart/form-data': { schema } } } };
  }
  if (!route.body) return {};
  return {
    requestBody: {
      required: true,
      content: { 'application/json': { schema: schemaOf(route.body, 'input') } },
    },
  };
}

function isJson(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
