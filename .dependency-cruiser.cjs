// Import graph rules (`pnpm lint:deps`). Layers: config → infra → common → modules → app/worker/cli.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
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
      comment:
        'A module uses another only through its *.module.ts (imports) and *.service.ts (injection). AuthModule mounts UsersController (invites need tokens).',
      from: { path: '^src/modules/([^/]+)/', pathNot: '^src/modules/auth/auth\\.module\\.ts$' },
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
