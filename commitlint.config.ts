// Conventional Commits: `type(scope): subject`, e.g. `feat(tasks): add due-date filter`. The scope
// is optional; when present it names a module, a src folder or a repo-wide area. Scopes come from
// the folders, so a new module is a valid scope at once.
import { existsSync, readdirSync } from 'node:fs';

import { RuleConfigSeverity, type UserConfig } from '@commitlint/types';

const SCOPE_ROOTS = ['src', 'src/modules'];

function folders(dir: string): string[] {
  // commitlint runs from the repo root (lefthook, CI).
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !/^[_.]/.test(entry.name))
    .map((entry) => entry.name);
}

const REPO_AREAS = ['repo', 'ci', 'deps', 'docs', 'tooling', 'release', 'db', 'docker'];
const scopes = [...new Set([...SCOPE_ROOTS.flatMap(folders), ...REPO_AREAS])].toSorted();

const config: UserConfig = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [RuleConfigSeverity.Error, 'always', scopes],
    'subject-case': [RuleConfigSeverity.Error, 'never', ['start-case', 'pascal-case', 'upper-case']],
    'body-max-line-length': [RuleConfigSeverity.Warning, 'always', 100],
  },
};

export default config;
