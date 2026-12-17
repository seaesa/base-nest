# base-nest

Standalone NestJS backend base: auth (JWT + rotating refresh), role permissions, tasks (reference
CRUD with paging), file uploads to S3, email and background jobs (BullMQ), health, metrics and
RFC 9457 errors. The HTTP contract is `openapi.json`; clients generate their own SDK from it.
Same API surface as base-python. Start with [AGENTS.md](./AGENTS.md) and
[docs/api-conventions.md](./docs/api-conventions.md).
