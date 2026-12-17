// Project rules that no published lint plugin covers. Loaded by `tools/lint/oxlint.base.json`
// (`jsPlugins`) and scoped with `overrides` globs. This file is shared byte-for-byte by every repo
// built from the same template (`pnpm sync:check`): repo-specific values go in rule options, never here.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const HOOK_NAME = /^use[A-Z0-9]/;
const PASCAL_CASE = /^[A-Z][A-Za-z0-9]*$/;
// A platform variant (`use-x.web.ts`, `use-x.ios.ts`) is the same hook for one platform.
const USE_FILE = /^use-[a-z0-9-]+(?:\.(?:web|native|ios|android))?\.tsx?$/;

const toPosix = (file) => file.replaceAll('\\', '/');
const basename = (context) => path.basename(context.filename);
const firstOption = (context) => context.options?.[0] ?? {};
const toRegExps = (patterns = []) => patterns.map((pattern) => new RegExp(pattern));

function declaredNames(node) {
  if (!node) return [];
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    return node.id ? [node.id] : [];
  }
  if (node.type === 'VariableDeclaration') {
    return node.declarations.filter((d) => d.id.type === 'Identifier').map((d) => d.id);
  }
  return [];
}

const exportedDeclaration = (statement) =>
  statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
    ? statement.declaration
    : statement;

/**
 * Hooks live in a `use-*.ts(x)` file named after them. Option `allowFiles`: extra regexps (tested
 * against the posix path) for role files that may hold several hooks, e.g. `\\.queries\\.ts$`.
 */
const hookFile = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { allowFiles: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const file = toPosix(context.filename);
    const allowFiles = toRegExps(firstOption(context).allowFiles);
    if (USE_FILE.test(basename(context)) || allowFiles.some((re) => re.test(file))) return {};
    const check = (id) => {
      if (id && HOOK_NAME.test(id.name)) {
        context.report({
          node: id,
          message: `Hook "${id.name}" must live in its own use-*.ts file (kebab-case of the hook name), not in ${basename(context)}.`,
        });
      }
    };
    return {
      Program(program) {
        for (const statement of program.body) {
          for (const id of declaredNames(exportedDeclaration(statement))) check(id);
        }
      },
    };
  },
};

/** `components/` holds React components (*.tsx, PascalCase exports) and nothing else. */
const componentsOnly = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const file = basename(context);
    return {
      Program(program) {
        if (!file.endsWith('.tsx') || file.startsWith('use-')) {
          context.report({
            node: program,
            message: `components/ holds React components only (*.tsx). Move "${file}" to hooks/, lib/ or the feature folder that owns it.`,
          });
        }
      },
      ExportNamedDeclaration(node) {
        if (node.exportKind === 'type') return;
        const ids = [
          ...declaredNames(node.declaration),
          ...node.specifiers.filter((s) => s.exportKind !== 'type').map((s) => s.exported),
        ];
        for (const id of ids) {
          if (id.type === 'Identifier' && !PASCAL_CASE.test(id.name)) {
            context.report({
              node: id,
              message: `components/ exports components only; move "${id.name}" to a use-*.ts hook or a lib/ module.`,
            });
          }
        }
      },
    };
  },
};

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white';
const COLOR_UTILITY =
  'bg|text|border(?:-[xytrblse])?|ring|ring-offset|outline|fill|stroke|from|via|to|divide|shadow|accent|caret|placeholder|decoration';
const RAW_COLOR = new RegExp(
  [
    `(?:^|[\\s:])(?:${COLOR_UTILITY})-(?:${PALETTE})(?:-\\d{2,3})?(?:\\/\\d+)?(?=$|[\\s"'\`])`,
    `(?:${COLOR_UTILITY})-\\[(?:#|rgb|hsl|oklch|color)`,
    '^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$',
    '^(?:rgba?|hsla?|oklch)\\(',
  ].join('|'),
);

/** Colors come from theme tokens; no Tailwind palette classes, hex, rgb, hsl or oklch literals. */
const noRawColor = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const message =
      'Colors come from @repo/theme tokens (bg-background, text-muted-foreground, …); no Tailwind palette, hex or rgb values.';
    const check = (node, value) => {
      if (typeof value === 'string' && RAW_COLOR.test(value)) context.report({ node, message });
    };
    return {
      Literal(node) {
        check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked);
      },
    };
  },
};

const isEndpoint = (decorator) =>
  decorator.expression.type === 'CallExpression' &&
  decorator.expression.callee.type === 'Identifier' &&
  decorator.expression.callee.name === 'Endpoint';

/** NestJS: `@Endpoint(route)` handlers return `RouteResult<typeof route>` so the contract is checked. */
const endpointReturnType = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { type: { type: 'string' } }, additionalProperties: false }],
  },
  create(context) {
    const wanted = context.options[0]?.type ?? 'RouteResult';
    return {
      MethodDefinition(node) {
        if (!node.decorators?.some(isEndpoint)) return;
        const returnType = node.value.returnType;
        const text = returnType ? context.sourceCode.getText(returnType) : '';
        if (!text.includes(`${wanted}<`)) {
          context.report({
            node: node.key,
            message: `@Endpoint handlers declare \`: Promise<${wanted}<typeof route>>\` so the compiler checks them against the contract.`,
          });
        }
      },
    };
  },
};

/** NestJS: business failures throw `AppException` (code + translated message), never a plain Error. */
const appExceptionOnly = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    return {
      ThrowStatement(node) {
        const thrown = node.argument;
        if (thrown.type !== 'NewExpression') return;
        if (thrown.callee.type === 'Identifier' && thrown.callee.name === 'AppException') return;
        context.report({
          node: thrown,
          message:
            'Business failures throw `new AppException(ErrorCode.X)` so clients get a code and a translated message; a plain Error becomes a 500.',
        });
      },
    };
  },
};

/** `../../x` couples a file to the folder tree; past one level up, go through the alias. */
const DEEP_RELATIVE = /^(?:\.\.\/){2,}/;
const MODULE_CALLS = new Set(['require', 'mock', 'doMock', 'importActual', 'unmock']);
const calleeName = (callee) => (callee.type === 'MemberExpression' ? callee.property.name : callee.name);
const noDeepRelativeImport = {
  meta: { type: 'suggestion', schema: [] },
  create(context) {
    const check = (source) => {
      if (source?.type !== 'Literal' || typeof source.value !== 'string') return;
      if (!DEEP_RELATIVE.test(source.value)) return;
      context.report({
        node: source,
        message: `\`${source.value}\` climbs two or more folders: import it through the alias (\`@/…\` in an app, \`#/…\` in a package).`,
      });
    };
    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      CallExpression(node) {
        if (MODULE_CALLS.has(calleeName(node.callee))) check(node.arguments[0]);
      },
    };
  },
};

const USE_DATE_FNS = 'Dates: use `date-fns` (and the shared date helpers).';
const USE_ES_TOOLKIT = 'Utilities: use the platform or `es-toolkit`.';
const USE_ZUSTAND = 'Client state: use Zustand (`*-store.ts` / `store.ts`).';
const USE_REACT_QUERY = 'Server state: use React Query through the shared client package hooks.';
const USE_RHF = 'Forms: use react-hook-form with the zod resolver.';
const USE_ZOD = 'Schemas: use Zod (shared with the API contract).';
const USE_HUGEICONS =
  'Icons: use Hugeicons (`@hugeicons/core-free-icons` + `@hugeicons/react` / `@hugeicons/react-native`) on both platforms.';
const USE_TAILWIND = 'Styling: use Tailwind classes (Uniwind on mobile) and theme tokens.';
const USE_I18N = 'Text: use `@repo/i18n`.';
const USE_AHOOKS = 'Generic React hooks: React itself and the stack first, then `ahooks`; no second hook library.';
const USE_SONNER = 'Toasts: use `sonner` (shadcn `Sonner`).';
const USE_BASE_UI =
  'Web primitives come from shadcn (`base-maia`, built on @base-ui/react): add them with the shadcn CLI.';
const USE_CLIENT = 'HTTP goes through the shared API client package (typed routes / generated SDK).';

/** One library per problem. Option `allow`: `{ "<module>": ["<path fragment>", …] }` where it is legal. */
const BANNED_MODULES = {
  moment: USE_DATE_FNS,
  'moment-timezone': USE_DATE_FNS,
  dayjs: USE_DATE_FNS,
  luxon: USE_DATE_FNS,
  '@js-joda/core': USE_DATE_FNS,
  lodash: USE_ES_TOOLKIT,
  'lodash-es': USE_ES_TOOLKIT,
  underscore: USE_ES_TOOLKIT,
  ramda: USE_ES_TOOLKIT,
  remeda: USE_ES_TOOLKIT,
  radash: USE_ES_TOOLKIT,
  redux: USE_ZUSTAND,
  '@reduxjs/toolkit': USE_ZUSTAND,
  'react-redux': USE_ZUSTAND,
  jotai: USE_ZUSTAND,
  recoil: USE_ZUSTAND,
  mobx: USE_ZUSTAND,
  'mobx-react-lite': USE_ZUSTAND,
  valtio: USE_ZUSTAND,
  swr: USE_REACT_QUERY,
  '@apollo/client': USE_REACT_QUERY,
  urql: USE_REACT_QUERY,
  ky: USE_CLIENT,
  got: USE_CLIENT,
  ofetch: USE_CLIENT,
  'node-fetch': USE_CLIENT,
  'cross-fetch': USE_CLIENT,
  superagent: USE_CLIENT,
  axios: USE_CLIENT,
  formik: USE_RHF,
  'react-final-form': USE_RHF,
  'final-form': USE_RHF,
  '@tanstack/react-form': USE_RHF,
  yup: USE_ZOD,
  joi: USE_ZOD,
  valibot: USE_ZOD,
  superstruct: USE_ZOD,
  arktype: USE_ZOD,
  'io-ts': USE_ZOD,
  'class-validator': USE_ZOD,
  'class-transformer': USE_ZOD,
  'lucide-react': USE_HUGEICONS,
  'lucide-react-native': USE_HUGEICONS,
  'react-icons': USE_HUGEICONS,
  '@expo/vector-icons': USE_HUGEICONS,
  'react-native-vector-icons': USE_HUGEICONS,
  '@heroicons/react': USE_HUGEICONS,
  '@tabler/icons-react': USE_HUGEICONS,
  '@phosphor-icons/react': USE_HUGEICONS,
  'styled-components': USE_TAILWIND,
  '@emotion/react': USE_TAILWIND,
  '@emotion/styled': USE_TAILWIND,
  'react-intl': USE_I18N,
  'next-intl': USE_I18N,
  '@lingui/react': USE_I18N,
  'react-hot-toast': USE_SONNER,
  'react-toastify': USE_SONNER,
  'react-use': USE_AHOOKS,
  'usehooks-ts': USE_AHOOKS,
  '@uidotdev/usehooks': USE_AHOOKS,
  '@mantine/hooks': USE_AHOOKS,
  '@radix-ui': USE_BASE_UI,
};

/** ahooks is the fallback for generic hooks; these overlap with libraries the stack already uses. */
const BANNED_AHOOKS = {
  useRequest: USE_REACT_QUERY,
  useAntdTable: USE_REACT_QUERY,
  useFusionTable: USE_REACT_QUERY,
  usePagination: USE_REACT_QUERY,
  useInfiniteScroll: USE_REACT_QUERY,
  useLocalStorageState: USE_ZUSTAND,
  useSessionStorageState: USE_ZUSTAND,
  useCookieState: USE_ZUSTAND,
  useReactive: USE_ZUSTAND,
  useSetState: 'Use `useState` or a Zustand store.',
};

const findBan = (source) =>
  Object.keys(BANNED_MODULES).find(
    (name) => source === name || source.startsWith(`${name}/`) || source.startsWith(`${name}.`),
  );

const preferredLibrary = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          allow: {
            type: 'object',
            additionalProperties: { type: 'array', items: { type: 'string' } },
          },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const file = toPosix(context.filename);
    const allow = firstOption(context).allow ?? {};
    const checkSource = (node, source) => {
      if (typeof source !== 'string') return;
      const name = findBan(source);
      if (!name || (allow[name] ?? []).some((fragment) => file.includes(fragment))) return;
      context.report({
        node,
        message: `\`${source}\` duplicates a library we already use. ${BANNED_MODULES[name]}`,
      });
    };
    return {
      ImportDeclaration(node) {
        checkSource(node.source, node.source.value);
        if (node.source.value !== 'ahooks') return;
        for (const specifier of node.specifiers) {
          const name = specifier.imported?.name;
          if (name && BANNED_AHOOKS[name]) {
            context.report({
              node: specifier,
              message: `\`ahooks\` \`${name}\` overlaps the stack. ${BANNED_AHOOKS[name]}`,
            });
          }
        }
      },
      ExportNamedDeclaration(node) {
        if (node.source) checkSource(node.source, node.source.value);
      },
      ExportAllDeclaration(node) {
        checkSource(node.source, node.source.value);
      },
      ImportExpression(node) {
        if (node.source.type === 'Literal') checkSource(node.source, node.source.value);
      },
    };
  },
};

const DISABLE_DIRECTIVE = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b/;
// `<directive> <rules> -- <reason>`: names the rule and says why.
const NAMED_WITH_REASON = /-disable(?:-next-line|-line)?\s+\S.*\s--\s+\S/s;
const TASK_TAG = /\b(?:TODO|FIXME|HACK|XXX)\b/;
const ISSUE_REFERENCE = /https?:\/\/\S+|#\d+/;

/**
 * A disable names the rule and says why; a task comment links the issue that tracks it. A blanket
 * disable silences this rule too, so `pnpm lint:disable` catches those with git grep.
 */
const commentHygiene = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const text = comment.value;
          if (DISABLE_DIRECTIVE.test(text)) {
            if (NAMED_WITH_REASON.test(text)) continue;
            context.report({
              node: comment,
              message:
                'A disable names the rule and says why: `oxlint-disable-next-line <rule> -- <reason>`. Prefer fixing the code.',
            });
          } else if (TASK_TAG.test(text) && !ISSUE_REFERENCE.test(text)) {
            context.report({
              node: comment,
              message: 'TODO/FIXME needs an issue link (URL or #123); otherwise do it now or delete it.',
            });
          }
        }
      },
    };
  },
};

/**
 * Each Prisma model belongs to one module, and only that module writes it. The schema is a folder
 * with one file per module (`prisma/schema/tasks.prisma`): a model in `tasks.prisma` belongs to
 * `<src>/modules/tasks/`; `schema.prisma` there holds the generator and datasource. Reading is free
 * (a join, `include`, report SQL), so queries stay one statement; a write (`create`, `update`,
 * `upsert`, `delete`, a nested write in `data`, `INSERT`/`UPDATE`/`DELETE` in raw SQL) outside the
 * owner goes through the owner's service, so a table's rules live in one place.
 * Options: { owners: { model: [extra path prefix] } (a writer outside the owning module, e.g. a
 * seed), clients: [name of the object holding the models], clientTypes: [type names that mark a
 * client; a parameter, property or variable typed with one, or a variable set to a client, counts
 * as a client too, so renaming `tx` does not hide a write], schema: path of the schema folder
 * (default apps/api/prisma/schema, then prisma/schema), modules: path prefix of the module folders
 * (default: `src/modules/` beside the schema's `prisma/`) }.
 */
const clientName = (node) => {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression' && !node.computed) return node.property.name;
  return null;
};

const WRITE_OPS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);
// `connect`, `disconnect` and `set` only change a foreign key; the other table is not touched.
const NESTED_WRITES = new Set([...WRITE_OPS, 'connectOrCreate']);
const RAW_SQL = new Set(['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe']);
const SQL_TABLE = /\b(insert\s+into|update|delete\s+from|from|join)\s+"?(\w+)"?/giu;
const SCHEMA_PATHS = ['apps/api/prisma/schema', 'prisma/schema'];
const lowerFirst = (name) => name.charAt(0).toLowerCase() + name.slice(1);

/** Delegate name → { relations: field → delegate }, SQL table name → delegate, delegate → module. */
function parseSchema(files) {
  const text = files.map(({ text: body }) => body).join('\n');
  const moduleOf = new Map();
  for (const { module, text: body } of files)
    for (const [, name] of body.matchAll(/^model\s+(\w+)/gmu)) moduleOf.set(lowerFirst(name), module);
  const blocks = [...text.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gmu)];
  const names = new Set(blocks.map(([, name]) => name));
  const models = new Map();
  const tables = new Map();
  for (const [, name, body] of blocks) {
    const relations = new Map();
    for (const [, field, type] of body.matchAll(/^\s+(\w+)\s+(\w+)(?:\[\])?\??/gmu)) {
      if (names.has(type)) relations.set(field, lowerFirst(type));
    }
    models.set(lowerFirst(name), relations);
    const table = /@@map\(\s*"(\w+)"\s*\)/u.exec(body)?.[1] ?? name;
    tables.set(table.toLowerCase(), lowerFirst(name));
  }
  return { models, tables, moduleOf };
}
const schemas = new Map();
function readSchema(option) {
  const dir = [option, ...SCHEMA_PATHS].find((candidate) => candidate && existsSync(candidate));
  if (!dir) return { models: new Map(), tables: new Map(), moduleOf: new Map(), dir: null };
  if (!schemas.has(dir)) {
    const files = readdirSync(dir)
      .filter((name) => name.endsWith('.prisma'))
      .map((name) => ({
        module: name === 'schema.prisma' ? null : name.slice(0, -'.prisma'.length),
        text: readFileSync(`${dir}/${name}`, 'utf8'),
      }));
    schemas.set(dir, { ...parseSchema(files), dir });
  }
  return schemas.get(dir);
}

const unwrap = (node) =>
  node && ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression'].includes(node.type)
    ? unwrap(node.expression)
    : node;
const keyName = (prop) => (prop.key?.type === 'Identifier' ? prop.key.name : String(prop.key?.value ?? ''));

/** The model behind `tx.trip` / `this.db.tx.trip`, or null. */
function delegateOf(node, clients) {
  if (node?.type !== 'MemberExpression' || node.computed) return null;
  if (node.property.type !== 'Identifier' || node.property.name.startsWith('$')) return null;
  return clients.has(clientName(node.object)) ? node.property.name : null;
}

/** Same-file constants an argument may point at (`select: runSelect`, `...base.select`). */
function makeResolver(named) {
  const resolve = (raw) => {
    const node = unwrap(raw);
    if (node?.type === 'Identifier') return named.has(node.name) ? resolve(named.get(node.name)) : null;
    if (node?.type === 'MemberExpression' && !node.computed) {
      const host = resolve(node.object);
      const prop = host?.properties?.find((p) => p.type === 'Property' && keyName(p) === node.property.name);
      return prop ? resolve(prop.value) : null;
    }
    return node;
  };
  return resolve;
}

/** Properties of an object argument, spreads of known constants flattened in. */
function propsOf(node, resolve) {
  const object = resolve(node);
  if (object?.type !== 'ObjectExpression') return [];
  return object.properties.flatMap((prop) =>
    prop.type === 'SpreadElement' ? propsOf(prop.argument, resolve) : [prop],
  );
}

const ARG_MODES = new Map([
  ['select', 'select'],
  ['include', 'select'],
  ['where', 'where'],
  ['cursor', 'where'],
  ['orderBy', 'where'],
  ['data', 'data'],
  ['create', 'data'],
  ['update', 'data'],
]);
const PASS_THROUGH = new Set(['AND', 'OR', 'NOT', 'some', 'every', 'none', 'is', 'isNot']);

/** Walks one Prisma query argument and reports every relation it reaches. */
function makeWalker({ schema, resolve, check }) {
  const walk = (node, model, mode) => {
    const value = resolve(node);
    if (value?.type === 'ArrayExpression') {
      for (const item of value.elements) walk(item, model, mode);
      return;
    }
    for (const prop of propsOf(node, resolve)) visit(prop, model, mode);
  };
  const followRelation = (prop, target, mode) => {
    if (mode === 'select') return walk(prop.value, target, 'args');
    if (mode !== 'data') return walk(prop.value, target, mode);
    for (const op of propsOf(prop.value, resolve)) walk(op.value, target, 'data');
  };
  const visit = (prop, model, mode) => {
    const key = keyName(prop);
    if (mode === 'args') {
      if (ARG_MODES.has(key)) walk(prop.value, model, ARG_MODES.get(key));
      return;
    }
    if (key === '_count') return walk(prop.value, model, 'args');
    if (PASS_THROUGH.has(key)) return walk(prop.value, model, mode);
    const target = schema.models.get(model)?.get(key);
    if (!target) return;
    const writes = mode === 'data' && propsOf(prop.value, resolve).some((p) => NESTED_WRITES.has(keyName(p)));
    if (mode !== 'data' || writes) check(prop.key, target, writes);
    followRelation(prop, target, mode);
  };
  return walk;
}

/** Tables a raw SQL template names, with whether the statement writes them. */
function sqlTables(quasi, tables) {
  const text = quasi.quasis.map((part) => part.value.cooked ?? part.value.raw).join(' ');
  return [...text.matchAll(SQL_TABLE)].flatMap(([, verb, table]) => {
    const model = tables.get(table.toLowerCase());
    return model ? [{ model, writes: !/^(from|join)$/iu.test(verb) }] : [];
  });
}

const prismaModelOwnership = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          owners: {
            type: 'object',
            additionalProperties: { type: 'array', items: { type: 'string' } },
          },
          clients: { type: 'array', items: { type: 'string' } },
          clientTypes: { type: 'array', items: { type: 'string' } },
          schema: { type: 'string' },
          modules: { type: 'string' },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const {
      owners = {},
      clients: clientNames = ['tx', 'prisma'],
      clientTypes = ['Tx', 'PrismaTx', 'PrismaService', 'PrismaClient', 'TransactionClient'],
      schema: schemaPath,
      modules,
    } = firstOption(context);
    const clients = new Set(clientNames);
    const typedClient = (annotation) => {
      const type = annotation?.typeAnnotation;
      if (type?.type !== 'TSTypeReference') return false;
      const name = type.typeName.type === 'TSQualifiedName' ? type.typeName.right.name : type.typeName.name;
      return clientTypes.includes(name);
    };
    const file = toPosix(context.filename);
    const schema = readSchema(schemaPath);
    const root = schema.dir && path.dirname(path.dirname(schema.dir));
    const moduleRoot = modules ?? (root && root !== '.' ? `${root}/src/modules/` : 'src/modules/');
    const ownersOf = (model) => {
      const module = schema.moduleOf.get(model);
      return [...(module ? [`${moduleRoot}${module}/`] : []), ...(owners[model] ?? [])];
    };
    const check = (node, model, writes) => {
      if (!writes) return;
      const allowed = ownersOf(model);
      if (allowed.length === 0) {
        context.report({
          node,
          message: `The "${model}" table has no owner. Put its model in prisma/schema/<module>.prisma.`,
        });
        return;
      }
      if (allowed.some((prefix) => file.includes(prefix))) return;
      context.report({
        node,
        message: `Only ${allowed.join(', ')} writes the "${model}" table. Call that module's service (or its api/) to change it; reading it here is fine.`,
      });
    };
    const named = new Map();
    const queries = [];
    return {
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && node.init) named.set(node.id.name, node.init);
        const init = unwrap(node.init);
        if (!init || !clients.has(clientName(init))) return;
        if (node.id.type === 'Identifier') clients.add(node.id.name);
        if (node.id.type !== 'ObjectPattern') return;
        for (const prop of node.id.properties)
          if (prop.type === 'Property' && !keyName(prop).startsWith('$')) check(prop, keyName(prop), true);
      },
      Identifier(node) {
        if (typedClient(node.typeAnnotation)) clients.add(node.name);
      },
      PropertyDefinition(node) {
        if (node.key.type === 'Identifier' && typedClient(node.typeAnnotation)) clients.add(node.key.name);
      },
      MemberExpression(node) {
        const model = delegateOf(node, clients);
        if (!model) return;
        const op = node.parent?.type === 'MemberExpression' ? node.parent.property?.name : undefined;
        check(node.property, model, WRITE_OPS.has(op));
        const call = node.parent?.parent;
        if (call?.type === 'CallExpression' && call.callee === node.parent && call.arguments[0])
          queries.push({ arg: call.arguments[0], model });
      },
      TaggedTemplateExpression(node) {
        const name = node.tag.type === 'MemberExpression' ? node.tag.property.name : node.tag.name;
        if (!RAW_SQL.has(name) && name !== 'sql') return;
        for (const { model, writes } of sqlTables(node.quasi, schema.tables)) check(node, model, writes);
      },
      'Program:exit'() {
        const walk = makeWalker({ schema, resolve: makeResolver(named), check });
        for (const { arg, model } of queries) walk(arg, model, 'args');
      },
    };
  },
};

const pascalOf = (kebab) => kebab.replaceAll(/(?:^|-)([a-z0-9])/g, (_match, char) => char.toUpperCase());
const camelOf = (kebab) => kebab.replaceAll(/-([a-z0-9])/g, (_match, char) => char.toUpperCase());

const isExport = (statement) =>
  statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration';

/** Names one export statement makes public: its declaration, a named default, `{ a as b }`. */
function namesOf(statement) {
  const { declaration } = statement;
  const names = declaredNames(declaration).map((id) => id.name);
  if (declaration?.type === 'Identifier') names.push(declaration.name);
  for (const specifier of statement.specifiers ?? []) {
    if (specifier.exported?.type === 'Identifier') names.push(specifier.exported.name);
  }
  return names;
}

const exportedNames = (program) => new Set(program.body.filter(isExport).flatMap(namesOf));

const DEFAULT_CLASS_ROLES = [
  'controller',
  'filter',
  'gateway',
  'guard',
  'interceptor',
  'module',
  'pipe',
  'policy',
  'processor',
  'service',
  'strategy',
];

/** The exports a file may be named after; empty when its name sets no expectation. */
function expectedExports(file, isComponentFolder, classRoles) {
  const role = /^([a-z0-9-]+)\.([a-z]+)\.ts$/.exec(file);
  if (role && classRoles.includes(role[2])) {
    return [pascalOf(role[1]) + pascalOf(role[2]), pascalOf(role[1])];
  }
  const stem = /^([a-z0-9-]+)(?:\.(?:web|native|ios|android))?\.(tsx?)$/.exec(file);
  if (!stem) return [];
  if (stem[1].startsWith('use-')) return [camelOf(stem[1])];
  return stem[2] === 'tsx' && isComponentFolder ? [pascalOf(stem[1])] : [];
}

const exportsClass = (program) =>
  program.body.some(
    (statement) => statement.type === 'ExportNamedDeclaration' && statement.declaration?.type === 'ClassDeclaration',
  );

/**
 * A file is named after what it exports, so the name finds the code: `use-tasks.ts` exports
 * `useTasks`, `components/task-card.tsx` exports `TaskCard`, and `tasks.service.ts` exports
 * `TasksService` (or `Tasks`). A `<name>.<role>.ts` file that exports no class (a policy of plain
 * functions) sets no expectation. Option `classRoles`: the suffixes that name a class.
 */
const fileExportName = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { classRoles: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const file = basename(context);
    const classRoles = firstOption(context).classRoles ?? DEFAULT_CLASS_ROLES;
    const isComponentFolder = toPosix(context.filename).includes('/components/');
    const expected = expectedExports(file, isComponentFolder, classRoles);
    if (expected.length === 0) return {};
    const isRoleFile = /\.[a-z]+\.ts$/.test(file);
    return {
      Program(program) {
        const names = exportedNames(program);
        if (names.size === 0 || expected.some((name) => names.has(name))) return;
        if (isRoleFile && !exportsClass(program)) return;
        context.report({
          node: program,
          message: `${file} must export ${expected.join(' or ')}: name the file after its main export, or rename the export.`,
        });
      },
    };
  },
};

const DEFAULT_BOOLEAN_PREFIXES = [
  'is',
  'has',
  'can',
  'should',
  'was',
  'were',
  'will',
  'did',
  'does',
  'are',
  'needs',
  'allows',
];
const COMPARISON = new Set(['==', '===', '!=', '!==', '<', '<=', '>', '>=', 'in', 'instanceof']);
const UPPER_CASE = /^[A-Z][A-Z0-9_]*$/;

/** True when the expression can only produce a boolean, judged from syntax alone. */
function isBooleanExpression(node) {
  if (!node) return false;
  if (node.type === 'Literal') return typeof node.value === 'boolean';
  if (node.type === 'UnaryExpression') return node.operator === '!';
  if (node.type === 'BinaryExpression') return COMPARISON.has(node.operator);
  return false;
}

const isUseState = (node) =>
  node?.type === 'CallExpression' &&
  ((node.callee.type === 'Identifier' && node.callee.name === 'useState') ||
    (node.callee.type === 'MemberExpression' && node.callee.property.name === 'useState'));

/**
 * Names say what a thing is. Types, classes, interfaces and enums are PascalCase, interfaces get no
 * `I` prefix, and a variable that holds a boolean reads as a question (`isOpen`, `hasRole`):
 * a boolean literal, `!x` or a comparison, or the state of `useState(true)`. UPPER_CASE
 * constants are exempt. Option `booleanPrefixes` replaces the prefix list.
 */
const naming = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: { booleanPrefixes: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const prefixes = firstOption(context).booleanPrefixes ?? DEFAULT_BOOLEAN_PREFIXES;
    const question = new RegExp(`^_?(?:${prefixes.join('|')})[A-Z0-9_]`);
    const pascal = (id, kind) => {
      if (id && !PASCAL_CASE.test(id.name)) {
        context.report({ node: id, message: `${kind} "${id.name}" must be PascalCase.` });
      }
    };
    const booleanName = (id) => {
      if (id?.type !== 'Identifier' || question.test(id.name) || UPPER_CASE.test(id.name)) return;
      context.report({
        node: id,
        message: `Boolean "${id.name}" must read as a question: start it with ${prefixes.slice(0, 4).join('/')}… (e.g. is${id.name.charAt(0).toUpperCase()}${id.name.slice(1)}).`,
      });
    };
    return {
      ClassDeclaration: (node) => pascal(node.id, 'Class'),
      TSTypeAliasDeclaration: (node) => pascal(node.id, 'Type'),
      TSEnumDeclaration: (node) => pascal(node.id, 'Enum'),
      TSInterfaceDeclaration(node) {
        pascal(node.id, 'Interface');
        if (/^I[A-Z]/.test(node.id.name)) {
          context.report({
            node: node.id,
            message: `Interface "${node.id.name}" must not carry an I prefix: name what it is.`,
          });
        }
      },
      VariableDeclarator(node) {
        if (isBooleanExpression(node.init)) booleanName(node.id);
        else if (
          node.id.type === 'ArrayPattern' &&
          isUseState(node.init) &&
          isBooleanExpression(node.init.arguments[0])
        ) {
          booleanName(node.id.elements[0]);
        }
      },
    };
  },
};

// A Tailwind utility that only places a box: display, flex/grid, spacing, size, position, overflow.
// Anything else (colour, border, radius, shadow, type) is a look and belongs to a component.
const LAYOUT_CLASS =
  /^(?:flex|inline-flex|grid|inline-grid|block|inline-block|inline|hidden|contents|table|table-row|table-cell|table-auto|table-fixed|flow-root|sr-only|not-sr-only|truncate|isolate|static|relative|absolute|fixed|sticky|grow|shrink|container|@container|visible|invisible|tabular-nums|break-words|break-all|wrap-break-word|wrap-anywhere|wrap-normal|group|peer|(?:(?:grid-cols|grid-rows)-\[[^\]]+\])|(?:(?:group|peer)\/[\w-]+)|(?:text-(?:left|center|right|start|end|wrap|nowrap|balance|pretty))|(?:align-(?:baseline|top|middle|bottom|text-top|text-bottom|sub|super))|(?:(?:flex|grow|shrink|basis|order|col|row|grid-cols|grid-rows|grid-flow|auto-cols|auto-rows|gap|gap-x|gap-y|space-x|space-y|items|justify|justify-items|justify-self|content|self|place-content|place-items|place-self|p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|w|h|size|min-w|min-h|max-w|max-h|inset|inset-x|inset-y|top|right|bottom|left|start|end|z|overflow|overflow-x|overflow-y|overscroll|aspect|line-clamp|whitespace|object|scroll-m|scroll-mx|scroll-my|scroll-mt|scroll-mr|scroll-mb|scroll-ml|scroll-ms|scroll-me|scroll-p|scroll-px|scroll-py|scroll-pt|scroll-pr|scroll-pb|scroll-pl|scroll-ps|scroll-pe|snap|columns|float|clear|pointer-events|select|cursor|touch)-(?:[^[(]+|\(--[\w-]+\))))$/;

/** Calls that join class lists, where an object's keys are classes. */
const CLASS_JOINERS = new Set(['cn', 'clsx', 'cx', 'twMerge', 'twJoin']);

/** Members that hold a class made elsewhere on purpose: a passed prop, a next/font variable. */
const PASSED_CLASS = new Set(['className', 'variable']);

const utilityOf = (token) => token.slice(token.lastIndexOf(':') + 1).replace(/^[!-]/, '');

/**
 * Screens compose parts; they do not style. On a plain element (`div`, `span`, `section`…, and
 * option `components`: ones that hand className to one, default Link and Image, and any part
 * imported from option `layoutOnlyFrom`, default `@/components/design-system/`) a
 * class may only lay it out (LAYOUT_CLASS, whose value may be a named `(--custom)` property, and a
 * grid template, which has no scale, may be written out `grid-cols-[…]`); a
 * colour, border, radius, shadow, type size or an arbitrary `[…]` value is a look, and a look lives in `components/ui` (shadcn), `components/reui`
 * or a named variant in `components/design-system`. `style` may only set CSS custom properties.
 */
const featureMarkup = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          components: { type: 'array', items: { type: 'string' } },
          layoutOnlyFrom: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    // Components that render one plain element and pass className straight to it, and every
    // component imported from `layoutOnlyFrom`: a design-system part owns its look, so a screen
    // may only place it.
    const { components = ['Link', 'Image'], layoutOnlyFrom = ['@/components/design-system/'] } = firstOption(context);
    const checked = new Set(components);
    const isPlain = (opening) =>
      opening.name.type === 'JSXIdentifier' && (/^[a-z]/.test(opening.name.name) || checked.has(opening.name.name));
    const checkText = (node, text) => {
      if (typeof text !== 'string') return;
      const looks = text.split(/\s+/).filter((t) => t && !LAYOUT_CLASS.test(utilityOf(t)));
      if (looks.length === 0) return;
      context.report({
        node,
        message: `"${looks.join(' ')}" is a look, not layout. Use a part from components/ui or components/reui (search the registry first: \`pnpm --filter web exec shadcn search @shadcn @reui -q <name>\`), or a named variant in components/design-system (Text for type). A plain element or a design-system part only takes layout classes here.`,
      });
    };
    // Class strings a file names once (`const box = '…'`), read where they are used.
    const named = new Map();
    // Read once the whole file is seen, so a constant below the component is known too.
    const pending = [];
    const reportHidden = (node) =>
      context.report({
        node,
        message:
          'Write the classes here (a string, `cn(...)`, a ternary) so lint can read them, or pass the `className` prop through. A class list kept elsewhere hides its look.',
      });
    const checkKeys = (node) => {
      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;
        checkText(prop.key, prop.key.type === 'Literal' ? prop.key.value : prop.key.name);
      }
    };
    // One reader per expression kind; a kind not listed (a boolean test, a number) holds no class.
    const readers = {
      Literal: (node) => checkText(node, node.value),
      TemplateLiteral: (node, isJoin) => {
        for (const quasi of node.quasis) checkText(quasi, quasi.value.cooked);
        for (const expression of node.expressions) checkValue(expression, isJoin);
      },
      JSXExpressionContainer: (node) => checkValue(node.expression),
      CallExpression: (node) => {
        const joins = node.callee.type === 'Identifier' && CLASS_JOINERS.has(node.callee.name);
        for (const argument of node.arguments) checkValue(argument, joins);
      },
      // `a && 'x'`: the left side is a condition; `a || 'x'` and `a ?? 'x'` may yield either side.
      LogicalExpression: (node, isJoin) => {
        if (node.operator !== '&&') checkValue(node.left, isJoin);
        checkValue(node.right, isJoin);
      },
      ConditionalExpression: (node, isJoin) => {
        checkValue(node.consequent, isJoin);
        checkValue(node.alternate, isJoin);
      },
      ArrayExpression: (node, isJoin) => {
        for (const element of node.elements) checkValue(element, isJoin);
      },
      // In cn/clsx an object's keys are classes; elsewhere (a cva call) they are variant names.
      ObjectExpression: (node, isJoin) => isJoin && checkKeys(node),
      Identifier: (node, isJoin) => {
        if (node.name === 'className') return;
        if (named.has(node.name)) checkValue(named.get(node.name), isJoin);
        else reportHidden(node);
      },
      // `props.className` passes a class through; next/font's `font.variable` only sets a variable.
      MemberExpression: (node) => {
        const name = node.property.type === 'Identifier' && !node.computed ? node.property.name : '';
        if (!PASSED_CLASS.has(name)) reportHidden(node);
      },
    };
    function checkValue(node, isJoin = false) {
      if (node) readers[node.type]?.(node, isJoin);
    }
    return {
      'Program:exit'() {
        for (const value of pending) checkValue(value);
      },
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && node.init) named.set(node.id.name, node.init);
      },
      ImportDeclaration(node) {
        if (!layoutOnlyFrom.some((prefix) => String(node.source.value).startsWith(prefix))) return;
        for (const specifier of node.specifiers) checked.add(specifier.local.name);
      },
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || !isPlain(node.parent)) return;
        if (node.name.name === 'className') pending.push(node.value);
        if (node.name.name !== 'style') return;
        const value = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : null;
        if (value?.type === 'ObjectExpression' && value.properties.every(isCustomProperty)) return;
        context.report({
          node,
          message:
            'A plain element takes no inline style. Pass a runtime value as a CSS custom property (`style={{ "--dot": color }}` with `bg-(--dot)` inside a design-system part).',
        });
      },
    };
  },
};

const isCustomProperty = (prop) =>
  prop.type === 'Property' &&
  ((prop.key.type === 'Literal' && String(prop.key.value).startsWith('--')) ||
    (prop.key.type === 'Identifier' && prop.key.name.startsWith('--')));

/**
 * A screen does not rebuild what the shadcn or ReUI registry ships. A feature file named like a
 * registry item (`stepper.tsx`, `timeline.tsx`) is refused. Option `registry`: path (from the repo
 * root) of the item list written by `node tools/lint/ui-registry.mjs`.
 */
const registryFirst = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { registry: { type: 'string' } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { registry = 'tools/lint/ui-registry.json' } = firstOption(context);
    const items = readRegistry(path.resolve(context.cwd ?? process.cwd(), registry));
    const stem = basename(context)
      .replace(/\.tsx?$/, '')
      .replace(/\.(?:web|native)$/, '');
    const item = items.get(stem);
    if (!item) return {};
    const source = item === '@shadcn' ? stem : `${item}/${stem}`;
    return {
      Program(node) {
        context.report({
          node,
          message: `"${stem}" is in the ${item} registry. Add it with \`pnpm --filter web ui:add ${source}\` and use it, or wrap it in components/design-system for a variant. This check reads only the file name: it reminds you to search the registry, it does not prove the screen rebuilds nothing. If the file is not that component, keep its name and say why in \`/* oxlint-disable repo/registry-first -- <why> */\`.`,
        });
      },
    };
  },
};

const registries = new Map();
/** Item name → the first registry listing it (`@shadcn` before `@reui`). */
function loadRegistry(file) {
  const map = new Map();
  if (!existsSync(file)) return map;
  const lists = Object.entries(JSON.parse(readFileSync(file, 'utf8')));
  for (const [registry, name] of lists.flatMap(([r, names]) => names.map((n) => [r, n]))) {
    if (!map.has(name)) map.set(name, registry);
  }
  return map;
}
function readRegistry(file) {
  if (!registries.has(file)) registries.set(file, loadRegistry(file));
  return registries.get(file);
}

/**
 * A design-system part is a named variant of a shadcn or ReUI part, so it imports one from
 * `components/ui` or `components/reui`. A part with nothing to build on (typography, a status dot)
 * is listed with its reason in option `primitives`, a JSON file `{ "<file stem>": "<why>" }`
 * (default `tools/lint/design-system-primitives.json`); a new entry there is a reviewed choice,
 * not a way round feature-markup.
 */
const designSystemPart = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { primitives: { type: 'string' } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { primitives = 'tools/lint/design-system-primitives.json' } = firstOption(context);
    const file = path.resolve(context.cwd ?? process.cwd(), primitives);
    const stem = basename(context).replace(/\.tsx?$/, '');
    if (readPrimitives(file).has(stem)) return {};
    let isBuiltOnPart = false;
    let hasOwnLook = false;
    const hasClassText = (value) => {
      if (!value || typeof value !== 'object') return false;
      if (Array.isArray(value)) return value.some(hasClassText);
      if (value.type === 'Literal') return typeof value.value === 'string' && value.value.trim() !== '';
      if (value.type === 'TemplateLiteral') return value.quasis.some((q) => q.value.raw.trim() !== '');
      return Object.entries(value).some(([key, child]) => key !== 'parent' && hasClassText(child));
    };
    return {
      ImportDeclaration(node) {
        if (/^@\/components\/(?:ui|reui)\/|^(?:\.\.\/)+(?:ui|reui)\//.test(String(node.source.value)))
          isBuiltOnPart = true;
      },
      JSXAttribute(node) {
        if (node.name.name === 'className' && hasClassText(node.value)) hasOwnLook = true;
      },
      CallExpression(node) {
        const name = node.callee.type === 'Identifier' ? node.callee.name : '';
        if ((name === 'cva' || CLASS_JOINERS.has(name)) && node.arguments.some(hasClassText)) hasOwnLook = true;
      },
      'Program:exit'(node) {
        // A part that only arranges other parts draws no look of its own.
        if (isBuiltOnPart || !hasOwnLook) return;
        context.report({
          node,
          message: `A design-system part builds on a part from components/ui or components/reui (add one with \`pnpm --filter web ui:add <name>\`). A part with nothing to build on goes in ${primitives} with its reason, for review.`,
        });
      },
    };
  },
};

const primitiveLists = new Map();
function readPrimitives(file) {
  if (!primitiveLists.has(file))
    primitiveLists.set(file, new Set(existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8'))) : []));
  return primitiveLists.get(file);
}

export default {
  meta: { name: 'repo' },
  rules: {
    'app-exception-only': appExceptionOnly,
    'comment-hygiene': commentHygiene,
    'components-only': componentsOnly,
    'design-system-part': designSystemPart,
    'endpoint-return-type': endpointReturnType,
    'feature-markup': featureMarkup,
    'file-export-name': fileExportName,
    'hook-file': hookFile,
    naming,
    'no-deep-relative-import': noDeepRelativeImport,
    'no-raw-color': noRawColor,
    'preferred-library': preferredLibrary,
    'prisma-model-ownership': prismaModelOwnership,
    'registry-first': registryFirst,
  },
};
