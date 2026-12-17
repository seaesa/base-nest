#!/usr/bin/env node
// A module's api/ folder holds what it publishes. Each file there must be used by another module,
// or by two features of its own module; a file only one feature uses belongs in that feature.
// Usage: node tools/lint/module-api.mjs [src root, default src]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(process.argv[2] ?? 'src');
const MODULES = path.join(SRC, 'modules');
const IMPORT = /(?:from|import|require)\s*\(?\s*['"]([^'"\n]+)['"]/gu;
const EXTENSIONS = ['.ts', '.tsx', '/index.ts'];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : walk(full);
    return /\.tsx?$/u.test(name) && !/\.spec\.tsx?$/u.test(name) ? [full] : [];
  });
}

function resolve(from, spec) {
  let base;
  if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null;
  const found = EXTENSIONS.map((ext) => base + ext).find((file) => existsSync(file));
  return found ?? null;
}

/** `module`, or `module/feature` for a file of the module outside its api/. */
function unitOf(file) {
  const parts = path.relative(MODULES, file).split(path.sep);
  if (parts[0] === '..' || parts.length < 2) return 'shared';
  return parts.length > 2 ? `${parts[0]}/${parts[1]}` : `${parts[0]}/`;
}

const files = walk(SRC);
const importers = new Map();
for (const file of files) {
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
    const target = resolve(file, spec);
    if (!target) continue;
    if (!importers.has(target)) importers.set(target, new Set());
    importers.get(target).add(file);
  }
}

const isApi = (file) => /\/modules\/[^/]+\/api\//u.test(file);
const moduleOf = (file) => path.relative(MODULES, file).split(path.sep)[0];

/** Every non-api unit that reaches `file`, directly or through other api/ files of its module. */
function usersOf(file) {
  const seen = new Set([file]);
  const units = new Set();
  const queue = [file];
  while (queue.length > 0) {
    for (const importer of importers.get(queue.shift()) ?? []) {
      const isOwnApi = isApi(importer) && moduleOf(importer) === moduleOf(file);
      if (!isOwnApi) units.add(unitOf(importer));
      else if (!seen.has(importer)) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return units;
}

const problems = [];
for (const file of files.filter(isApi)) {
  const own = moduleOf(file);
  const units = [...usersOf(file)];
  const outside = units.filter((unit) => !unit.startsWith(`${own}/`));
  if (outside.length > 0 || units.length >= 2) continue;
  const where = units[0] ? `only ${units[0]} uses it: move it there` : 'nothing uses it';
  problems.push(`${path.relative(process.cwd(), file)}: ${where}.`);
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Module api OK (${files.filter(isApi).length} published files).`);
