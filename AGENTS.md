# base-nest — NestJS modular monolith

A neutral production backend: REST API + BullMQ worker from one codebase. Node 26, NestJS 12,
Prisma 7 (Postgres), Redis, S3. pnpm for packages, tools pinned in `mise.toml`. It serves any
client; it never depends on one. Clients generate their SDK from `openapi.json`.

## Layout

```
src/
  main.ts / worker.ts      HTTP API / job worker entry points; http-setup.ts = middleware + /openapi.json
  app.module.ts            modules + global ProblemFilter, ContractInterceptor, AuthGuard
  config/                  env.ts (zod) + AppConfig: the only process.env reader
  common/
    http/                  defineRoute, @Endpoint, ContractInterceptor, OpenAPI builder, pagination
    errors/                AppException, ProblemFilter (RFC 9457), ErrorCode
    auth/                  AuthGuard (global, fail-closed), permissions per role, @CurrentUser, @Public
  infra/                   prisma, redis, queue names + payloads, mail, storage (S3), metrics, logger
  modules/<module>/        <m>.schemas.ts · <m>.routes.ts · <m>.service.ts · <m>.controller.ts · <m>.module.ts
                           auth · users · tasks (reference CRUD) · files · health
  worker/                  BullMQ processors (email, tasks + hourly scheduler)
  cli/                     export-openapi, create-user
prisma/                    schema.prisma + migrations (each starts with lock/statement timeouts)
test/                      e2e against the real app, Postgres, Redis and S3 (compose.yaml)
openapi.json               the committed contract; CI fails when stale or on a breaking change
```

## Writing an endpoint

1. Schemas in `<m>.schemas.ts` (zod; `.meta({ id: 'Name' })` names it in OpenAPI).
2. A route in `<m>.routes.ts`: `defineRoute({ method, path, operationId, tag, auth, permission, body,
   query, params, response, status })`. `auth: false` makes it public; default is signed in;
   `'verified'` also needs a confirmed email. `@Get/@Post` are refused in modules (oxlint).
3. Controller method with `@Endpoint(route)` and the standard `@Body/@Query/@Param` (already parsed
   by `ContractInterceptor`), returning `Promise<ResultOf<typeof route>>`. The response passes
   through its schema, so unlisted fields never leave.
4. Logic in the service. Errors are `new AppException(HttpStatus.X, 'code', 'message', { field })`;
   codes live in `common/errors/error-code.ts`. Someone else's row answers 404 like a missing one.
5. `pnpm openapi` and commit `openapi.json`; add e2e cases in `test/`.

## Rules

- **Data:** Prisma through `PrismaService`; a schema change = `pnpm db:migrate --name <change>
  --create-only`, put the timeout header first, `pnpm db:check`, then apply. Timestamps `Timestamptz(3)`.
- **Modules:** a module uses another only through its `*.module.ts` and `*.service.ts`
  (dependency-cruiser). `config/ infra/ common/` never import `modules/`.
- **Jobs:** queue names and payloads in `infra/queue/queues.ts`; processors live only in
  `WorkerModule`. Jobs are idempotent (3 attempts, exponential backoff). Email always goes through
  the `email` queue, after the database write.
- **Auth:** access JWT (15 min) + rotating refresh token tracked in Redis; reusing a refresh token
  revokes its whole family. A role change or lock bumps `tokenVersion`, ending every session.
- **Links in emails** come from per-deploy URL templates (`VERIFY_EMAIL_URL`, `RESET_PASSWORD_URL`,
  `TASK_URL`), never from a client codebase.
- HTTP contract for clients: `docs/api-conventions.md` (shared with base-python).

## Commands

```bash
mise install && pnpm install && lefthook install
docker compose up -d --wait     # Postgres, Redis, S3 (RustFS), Mailpit
pnpm db:deploy && pnpm dev      # http://localhost:3000/api/v1, spec at /openapi.json
pnpm start:worker
mise run check                  # everything CI runs
```

`mise run check` = oxfmt · oxlint (type-aware, sonarjs, strict limits) · tsc (TypeScript 7) ·
dependency-cruiser layers · knip (dead code and exports) · prisma-lint · gitleaks · typos ·
hadolint · shellcheck · actionlint · migrations in sync + squawk · openapi.json current + oasdiff
breaking vs `main` · vitest with 85% coverage. `mise run audit` checks dependencies for CVEs.

Done = `mise run check` green.
