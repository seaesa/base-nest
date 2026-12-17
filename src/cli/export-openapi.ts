import 'reflect-metadata';

import { writeFileSync } from 'node:fs';

import { openApiOf } from '@/http-setup';

/** Writes `openapi.json` (or the given path): the committed contract CI diffs for breaking changes. */
const target = process.argv[2] ?? 'openapi.json';
writeFileSync(target, `${JSON.stringify(openApiOf(), null, 2)}\n`);
