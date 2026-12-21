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
prisma/                    schema/<module>.prisma (only that module writes its models) + migrations (each starts with lock/statement timeouts)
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
- **Modules:** a module uses another only through its `*.module.ts`, its `*.service.ts` and its
  `api/` folder (dependency-cruiser). `api/` holds plain functions over a transaction that the module
  publishes; it never imports the module's own features, takes services as typed arguments, and each
  file there is used by another module or by two of the module's features (`tools/lint/module-api.mjs`).
  There is no shared `domain/` folder: shared code lives with the module that owns its tables. Features
  that write the same tables are one context, one module folder with the features inside it.
  `config/ infra/ common/` never import `modules/`.
- **Tables:** which module may use which is `MODULE_DEPS` in `.dependency-cruiser.cjs`. A model lives in
  `prisma/schema/<module>.prisma` and only that module writes it (`repo/prisma-model-ownership`:
  create, update, delete, nested writes and raw SQL). Reads are free, so a screen joins in one
  query; changing another module's table goes through that module's service.
- **Jobs:** queue names and payloads in `infra/queue/queues.ts`; processors live only in
  `WorkerModule`. Jobs are idempotent (3 attempts, exponential backoff). Email always goes through
  the `email` queue, after the database write.
- **Auth:** access JWT (15 min) + rotating refresh token tracked in Redis; reusing a refresh token
  revokes its whole family. A role change or lock bumps `tokenVersion`, ending every session.
- **Links in emails** come from per-deploy URL templates (`VERIFY_EMAIL_URL`, `RESET_PASSWORD_URL`,
  `TASK_URL`), never from a client codebase.
- **Placement:** a file sits where `structure.config.json` allows it: a module is
  `<m>.{module,routes,schemas,controller,service}.ts` (+ `*.policy.ts`, `*-emails.ts`), a controller
  needs its routes file, routes need their schemas, a spec needs its source beside it. No `utils`,
  `helpers`, `index.ts` barrels or `*-parts` names.
- **Env:** every variable is in `src/config/env.ts` and `.env.example` (`lint:env`); only `AppConfig`
  reads `process.env`.
- **Public routes:** `src/route-access.spec.ts` lists every `auth: false` operation; a new public
  route fails it until the list is updated on purpose. Every contract handler uses `@Endpoint`.
  `src/di-wiring.spec.ts` fails when a provider or controller loses its decorator.
- **Errors:** inside `src/modules` only `AppException` is thrown (`repo/app-exception-only`).
- **One way per job:** before adding a helper, constant or file, look for the one that exists; the
  Stop hook (`tools/agent/review-new-surface.mjs`) lists new surface once per session, and the
  PostToolUse hook lints each edited file.
- A `// oxlint-disable…` always carries `-- reason` (`lint:disable`).
- HTTP contract for clients: `docs/api-conventions.md` (shared with base-python).

## Commands

```bash
mise install && pnpm install && lefthook install
docker compose up -d --wait     # Postgres, Redis, S3 (RustFS), Mailpit
pnpm db:deploy && pnpm dev      # http://localhost:3000/api/v1, spec at /openapi.json
pnpm start:worker
mise run check                  # everything CI runs
mise run check:fast             # the pre-push gate: static checks, no database or network
```

`mise run check` = oxfmt · oxlint (type-aware, sonarjs, strict limits, `repo/*` rules) · ast-grep
(`tools/ast-grep`) · file layout · env documented · cspell · justified disables · jscpd · type-coverage
99% strict · tsc (TypeScript 7) · dependency-cruiser layers (no DB access from controllers) · knip ·
prisma-lint · gitleaks · hadolint · shellcheck · actionlint · zizmor · migrations in sync + squawk ·
openapi.json current + oasdiff breaking vs `main` (a doc-only fix that matches what the API already did
goes, with its reason, into `openapi.breaking-ignore`; a real break goes to `/api/v2`) · vitest with 85% coverage. Commits follow
commitlint (Conventional Commits, scope = a module or src folder). `mise run audit` checks dependencies for CVEs.

CI also runs `mise run test:diff` (changed lines ≥ 90% covered, on PRs) and `mise run fuzz`
(Schemathesis on a running build: every operation with valid and invalid input; a check switched off
for one operation in `schemathesis.toml` says why). `mise run mutate` (Stryker) runs weekly.
`mise run load` (k6, `scripts/load.js`, the same script for base-nest and base-python) hits a running
build at `BASE_URL`: 20 users for 30 s must stay under p95 200 ms with < 1% errors.
The contract must say what validation does: text that is trimmed and required uses `filledText()`.

Done = `mise run check` green.
