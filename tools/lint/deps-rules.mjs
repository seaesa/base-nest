// Every `path` of a dependency-cruiser rule must match a file in the repo. A pattern that matches
// nothing (`^src/` when depcruise runs from the root and sees `apps/web/src/…`) turns the rule off
// without a word. `$1`-style group references stand for one path segment.
// Usage: node tools/lint/deps-rules.mjs [config=.dependency-cruiser.cjs]
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const configPath = resolve(process.argv[2] ?? '.dependency-cruiser.cjs');
const { forbidden = [] } = createRequire(import.meta.url)(configPath);
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

/** A rule side can name npm packages (`node_modules/…`), which git does not list. */
const isPackagePattern = (pattern) => pattern.includes('node_modules');
const asList = (value) => (Array.isArray(value) ? value : [value]);

function deadPatterns(side) {
  if (!side?.path) return [];
  return asList(side.path).filter((pattern) => {
    if (isPackagePattern(pattern)) return false;
    const re = new RegExp(pattern.replaceAll(/\$\d/g, '[^/]+'));
    return !files.some((file) => re.test(file));
  });
}

const problems = forbidden.flatMap(({ name, from, to }) =>
  [...deadPatterns(from), ...deadPatterns(to)].map(
    (pattern) => `${name}: path '${pattern}' matches no file, so the rule never fires.`,
  ),
);

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Dependency rules OK (${forbidden.length} rules match files).`);
