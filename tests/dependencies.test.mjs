// Every package the site code imports must be a direct dependency of website/package.json.
// npm hoists transitive packages, so an undeclared import still builds here; pnpm links only declared packages, so
// the same import fails to build in a pnpm project (measured 2026-09-17: `@docusaurus/theme-common` and
// `@docusaurus/plugin-content-docs/client` → "Module not found" in a pnpm 9.1.0 workspace).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {builtinModules} from 'node:module';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(join(siteDir, 'package.json'), 'utf8'));

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const siteFiles = () => [
  ...walk(join(siteDir, 'src')).filter((file) => SOURCE.test(file)),
  join(siteDir, 'docusaurus.config.ts'),
  join(siteDir, 'sidebars.ts'),
];

// `@docusaurus/Link`, `@docusaurus/router`, … are aliases Docusaurus resolves to its own client exports, not packages.
const CORE_CLIENT_ALIASES = new Set(
  readdirSync(join(siteDir, 'node_modules', '@docusaurus', 'core', 'lib', 'client', 'exports'))
    .filter((file) => file.endsWith('.js'))
    .map((file) => `@docusaurus/${file.slice(0, -'.js'.length)}`),
);
const THEME_ALIAS = /^@(theme|theme-original|theme-init|site|generated)\//;
const BUILTINS = new Set(builtinModules);

/** Package name of an import specifier, or undefined when it is not a package (relative path, builtin, alias). */
function packageOf(specifier) {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:')) return undefined;
  if (THEME_ALIAS.test(specifier) || CORE_CLIENT_ALIASES.has(specifier) || BUILTINS.has(specifier)) return undefined;
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** Packages imported by the site code, split into runtime imports and type-only imports. */
function scanImports() {
  const runtime = new Set();
  const typeOnly = new Set();
  for (const file of siteFiles()) {
    const source = readFileSync(file, 'utf8');
    for (const [, kind, specifier] of source.matchAll(/^\s*(?:import|export)\s+(type\s+)?[^;'"]*?\bfrom\s+['"]([^'"]+)['"]/gm)) {
      const name = packageOf(specifier);
      if (name) (kind ? typeOnly : runtime).add(name);
    }
    const bare = [
      ...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
      ...source.matchAll(/\b(?:require(?:\.resolve)?|import)\(\s*['"]([^'"]+)['"]\s*\)/g),
    ];
    for (const [, specifier] of bare) {
      const name = packageOf(specifier);
      if (name) runtime.add(name);
    }
  }
  return {runtime, typeOnly};
}

test('the scan sees each import form the site code uses', () => {
  const {runtime, typeOnly} = scanImports();
  // Hand-picked from the source: a named import (theme/Footer), a subpath import (theme/DocItem/TOC/Desktop),
  // a default import (plugins/scalar-api-reference), a require.resolve() call (docusaurus.config.ts), a type import.
  for (const name of ['@docusaurus/theme-common', '@docusaurus/plugin-content-docs', '@scalar/docusaurus', '@fontsource-variable/inter']) {
    assert.ok(runtime.has(name), `scan missed runtime import of ${name}`);
  }
  assert.ok(typeOnly.has('@docusaurus/types'), 'scan missed the type-only import of @docusaurus/types');
  assert.ok(!runtime.has('@docusaurus/Link') && !runtime.has('@theme-original/MDXComponents'), 'an alias was taken for a package');
});

test('every package the site code imports at runtime is listed in dependencies', () => {
  const {runtime} = scanImports();
  const undeclared = [...runtime].filter((name) => !(name in (pkg.dependencies ?? {}))).sort();
  assert.deepEqual(undeclared, []);
});

test('every package imported only for types is listed in dependencies or devDependencies', () => {
  const {runtime, typeOnly} = scanImports();
  const declared = {...pkg.dependencies, ...pkg.devDependencies};
  const undeclared = [...typeOnly].filter((name) => !runtime.has(name) && !(name in declared)).sort();
  assert.deepEqual(undeclared, []);
});
