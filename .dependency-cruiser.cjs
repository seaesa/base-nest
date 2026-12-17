// Import graph rules (`pnpm lint:deps`). Layers: config → infra → common → modules → app/worker/cli.
const { readdirSync } = require('node:fs');

/**
 * Which modules each module may use. A new edge is a design decision, so it is written here and
 * reviewed. Edges point one way only: a module that needs to talk back emits a job or takes a callback.
 */
const MODULE_DEPS = {
  auth: ['users'],
  files: [],
  health: [],
  tasks: ['users'],
  users: [],
};

const modules = readdirSync(`${__dirname}/src/modules`);
const unlisted = modules.filter((name) => !(name in MODULE_DEPS));
if (unlisted.length > 0) throw new Error(`Add ${unlisted.join(', ')} to MODULE_DEPS in .dependency-cruiser.cjs`);

const moduleDeps = modules.map((name) => ({
  name: `module-deps-${name}`,
  severity: 'error',
  comment: `${name} may only use: ${MODULE_DEPS[name].join(', ') || 'no other module'} (MODULE_DEPS).`,
  from: { path: `^src/modules/${name}/` },
  to: { path: '^src/modules/', pathNot: [name, ...MODULE_DEPS[name]].map((allowed) => `^src/modules/${allowed}/`) },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    ...moduleDeps,
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'A runtime import cycle: load order decides what is undefined. Type-only cycles are erased.',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
    {
      name: 'shared-not-to-modules',
      severity: 'error',
      comment: 'config/, infra/ and common/ serve the modules, never the other way.',
      from: { path: '^src/(config|infra|common)/', pathNot: '^src/common/auth/auth\\.guard\\.ts$' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'module-isolation',
      severity: 'error',
      comment: 'A module uses another only through its *.module.ts (imports) and *.service.ts (injection).',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/',
        pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/[^/]+\\.(module|service|schemas)\\.ts$'],
      },
    },
    {
      name: 'modules-not-to-entry',
      severity: 'error',
      comment: 'Entry points (main, worker, cli, app.module, http-setup) compose modules; modules never import them.',
      from: { path: '^src/(modules|common|infra|config)/' },
      to: { path: '^src/(main|worker|app\\.module|http-setup)\\.ts$|^src/(cli|worker)/' },
    },
    {
      name: 'no-test-code-in-src',
      severity: 'error',
      comment: 'Production code never imports test helpers.',
      from: { path: '^src/', pathNot: '\\.spec\\.ts$' },
      to: { path: '^test/|\\.spec\\.ts$' },
    },
    {
      name: 'not-to-dev-dependency',
      severity: 'error',
      comment: 'Production code only imports runtime dependencies.',
      from: { path: '^src/', pathNot: '\\.spec\\.ts$' },
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'controller-not-to-database',
      severity: 'error',
      comment: 'A controller maps a route to a service; database, cache and queue access live in services.',
      from: { path: '^src/modules/.+\\.controller\\.ts$' },
      to: { path: '^src/(infra/(prisma|redis|queue)|generated)/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'no-orphans',
      severity: 'error',
      comment: 'A file nothing imports is dead (entry points and specs excepted).',
      from: {
        orphan: true,
        pathNot: ['\\.d\\.ts$', '\\.spec\\.ts$', '^src/(main|worker)\\.ts$', '^src/cli/', '^src/generated/'],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: ['node_modules', 'src/generated'] },
    exclude: { path: ['src/generated'] },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'require', 'node', 'default'] },
  },
};
