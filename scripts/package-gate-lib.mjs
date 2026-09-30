// Checks used by scripts/package-gate.mjs, kept apart so node:test can prove each one fails when it should
// (story "package-theme-npm", member 50). No child processes here: only files and strings.
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, copyFileSync} from 'node:fs';
import {join} from 'node:path';

const backslash = String.fromCharCode(92);

export function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Problems with the file list of the packed .tgz (paths as npm prints them, without the leading `package/`). */
export function checkTarballFiles(files) {
  const problems = [];
  for (const required of ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'lib/index.js', 'lib/index.d.ts', 'lib/preset.js', 'lib/preset.d.ts']) {
    if (!files.includes(required)) problems.push(`missing ${required}`);
  }
  for (const file of files) {
    if (/^lib\/.*\.tsx?$/.test(file) && !file.endsWith('.d.ts')) problems.push(`TypeScript source in lib/: ${file}`);
    if (/(^|\/)(node_modules|tests?|e2e|scripts)\//.test(file)) problems.push(`not for publishing: ${file}`);
  }
  return problems;
}

/** The folder and its ancestors down to two levels below the root, in the spellings a bundle can carry (lower case). */
export function machinePaths(dir) {
  const parts = dir.split(/[\\/]+/).filter(Boolean);
  const drive = /^[A-Za-z]:$/.test(parts[0]) ? parts.shift() : '';
  const needles = new Set();
  for (let n = parts.length; n >= Math.min(2, parts.length) && n > 0; n--) {
    const segments = parts.slice(0, n);
    const back = drive + backslash + segments.join(backslash);
    for (const spelling of [`${drive}/${segments.join('/')}`, back, back.split(backslash).join(backslash + backslash)]) {
      needles.add(spelling.toLowerCase());
    }
  }
  return [...needles];
}

/** Custom property names a stylesheet declares (not the ones it only reads with var()), each once, in order. */
export function declaredCustomProperties(css) {
  return [...new Set([...css.matchAll(/(?:^|[{;\s])(--[\w-]+)\s*:/g)].map((m) => m[1]))];
}

/**
 * Problems with the build of a blank site that installed the package: the theme is there (TOC wrapper, every token
 * in `tokenNames`, fonts), the API page and its script are there, every CSS url() sits under baseUrl and exists, and no
 * text file names the folder the site was built in.
 */
export function checkBuild(buildDir, {baseUrl = '/', siteDir, docPage = 'docs/intro/index.html', tokenNames = ['--color-brand-600']} = {}) {
  const problems = [];
  const read = (file) => readFileSync(file, 'utf8');
  const page = join(buildDir, docPage);
  if (!existsSync(page)) {
    problems.push(`missing ${docPage}`);
  } else {
    const html = read(page);
    if (!html.includes('theme-doc-toc-desktop')) problems.push(`${docPage}: no desktop table of contents`);
    if (!html.includes('On this page')) problems.push(`${docPage}: no "On this page" heading (the theme's TOC wrapper)`);
  }
  const css = walk(join(buildDir, 'assets', 'css')).filter((f) => f.endsWith('.css')).map(read).join('\n');
  const bundled = new Set(declaredCustomProperties(css));
  const missing = tokenNames.filter((name) => !bundled.has(name));
  if (missing.length === tokenNames.length) problems.push('bundled CSS has no theme tokens');
  else if (missing.length > 0) problems.push(`bundled CSS lacks ${missing.length} of ${tokenNames.length} theme tokens, e.g. ${missing.slice(0, 3).join(', ')}`);
  if (!css.includes('Inter Variable')) problems.push('bundled CSS has no Inter font');
  for (const [, raw] of css.matchAll(/url\(\s*([^)]+?)\s*\)/g)) {
    const url = raw.replace(/^['"]|['"]$/g, '');
    if (url.startsWith('data:')) continue;
    if (!url.startsWith(baseUrl)) problems.push(`CSS url() outside baseUrl ${baseUrl}: ${url}`);
    else if (!existsSync(join(buildDir, url.slice(baseUrl.length).split(/[?#]/)[0]))) problems.push(`CSS url() to a missing file: ${url}`);
  }
  if (!existsSync(join(buildDir, 'api', 'index.html'))) problems.push('missing api/index.html (the API page)');
  const scalar = join(buildDir, 'scalar');
  const script = existsSync(scalar) ? readdirSync(scalar).map((v) => join(scalar, v, 'standalone.js')).find(existsSync) : undefined;
  if (!script) problems.push('missing scalar/<version>/standalone.js');
  const js = walk(join(buildDir, 'assets', 'js')).filter((f) => f.endsWith('.js')).map(read).join('\n');
  if (!js.includes(`${baseUrl}scalar/`)) problems.push(`no ${baseUrl}scalar/ script path in the bundle`);
  if (siteDir) {
    const needles = machinePaths(siteDir);
    for (const file of walk(buildDir).filter((f) => /\.(js|css|html|json|txt|xml|svg)$/.test(f))) {
      const text = read(file).toLowerCase();
      const found = needles.find((needle) => text.includes(needle));
      if (found) problems.push(`machine path ${found} in ${file.slice(buildDir.length + 1)}`);
    }
  }
  return problems;
}

/** Runs named steps in order; the first failure stops the run and names the step. Returns the names that ran. */
export async function runSteps(steps, log = () => {}) {
  const done = [];
  for (const [name, step] of steps) {
    log(`▶ ${name}`);
    try {
      await step();
    } catch (error) {
      throw new Error(`package gate: step "${name}" failed\n${error instanceof Error ? error.message : String(error)}`, {cause: error});
    }
    done.push(name);
  }
  return done;
}

/**
 * Writes a blank Docusaurus site with docs, a Mermaid diagram and the API page. The package comes from `tgz` (before
 * publishing) or from the registry at exactly `version` (after publishing). `overrides` pins transitive packages
 * ({name: version}) — in package.json for npm, in pnpm-workspace.yaml for pnpm.
 */
export function writeBlankSite(dir, {tgz, version, openapi, manager = 'npm', overrides = {}}) {
  if (!tgz && !version) throw new Error('writeBlankSite: pass tgz or version');
  mkdirSync(join(dir, 'content'), {recursive: true});
  mkdirSync(join(dir, 'openapi'), {recursive: true});
  mkdirSync(join(dir, 'src', 'pages'), {recursive: true});
  const pkg = {
    name: 'tdocs-gate-site',
    private: true,
    version: '0.0.0',
    dependencies: {
      '@docusaurus/core': '3.10.2',
      '@docusaurus/faster': '3.10.2',
      '@docusaurus/plugin-content-docs': '3.10.2',
      '@docusaurus/preset-classic': '3.10.2',
      '@docusaurus/theme-common': '3.10.2',
      '@docusaurus/theme-mermaid': '3.10.2',
      '@scalar/api-reference': '1.69.0',
      '@scalar/docusaurus': '0.8.40',
      'docusaurus-theme-tdocs': tgz ? `file:${tgz.split(backslash).join('/')}` : version,
      react: '19.3.0',
      'react-dom': '19.3.0',
    },
    devDependencies: {
      '@docusaurus/module-type-aliases': '3.10.2',
      '@docusaurus/tsconfig': '3.10.2',
      '@docusaurus/types': '3.10.2',
      '@types/react': '19.3.0',
      typescript: '6.0.3',
    },
    browserslist: {production: ['>0.5%', 'not dead', 'not op_mini all'], development: ['last 3 chrome version']},
  };
  const pinned = Object.entries(overrides);
  if (manager === 'npm' && pinned.length > 0) pkg.overrides = overrides;
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
  if (manager === 'pnpm') {
    // pnpm 11 stops on install scripts nobody approved; none of these is needed to build the site.
    const lines = ['allowBuilds:', "  '@swc/core': false", '  core-js: false', '  vue-demi: false'];
    if (pinned.length > 0) lines.push('overrides:', ...pinned.map(([name, v]) => `  '${name}': ${v}`));
    writeFileSync(join(dir, 'pnpm-workspace.yaml'), `${lines.join('\n')}\n`);
  }
  writeFileSync(join(dir, 'tsconfig.json'), `${JSON.stringify({extends: '@docusaurus/tsconfig', compilerOptions: {baseUrl: '.', ignoreDeprecations: '6.0', strict: true}, exclude: ['.docusaurus', 'build']}, null, 2)}\n`);
  writeFileSync(
    join(dir, 'docusaurus.config.ts'),
    [
      "import type {Config} from '@docusaurus/types';",
      "import type {PresetOptions} from 'docusaurus-theme-tdocs/preset';",
      '',
      'const config: Config = {',
      "  title: 'Gate',",
      "  url: 'https://example.com',",
      "  baseUrl: process.env.GATE_BASE_URL ?? '/',",
      '  future: {v4: true},',
      "  onBrokenLinks: 'throw',",
      "  markdown: {format: 'detect', mermaid: true},",
      '  presets: [',
      '    [',
      "      'docusaurus-theme-tdocs/preset',",
      '      {',
      "        docs: {path: 'content'},",
      '        blog: false,',
      "        githubUrl: 'https://github.com/example/example',",
      "        search: {hashed: true, indexBlog: false, indexPages: false, docsDir: 'content', docsRouteBasePath: 'docs'},",
      "        api: {route: '/api', spec: 'openapi/api.yaml', sidebarIcons: {'tag/users': 'user'}},",
      '      } satisfies PresetOptions,',
      '    ],',
      '  ],',
      '  themeConfig: {',
      "    navbar: {title: 'Gate', items: [{label: 'Docs', to: '/docs/intro'}, {label: 'API', to: '/api'}, {type: 'search', position: 'right'}]},",
      "    footer: {style: 'light', links: [{label: 'Docs', to: '/docs/intro'}]},",
      "    mermaid: {theme: {light: 'base', dark: 'base'}},",
      '  },',
      '};',
      '',
      'export default config;',
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'content', 'intro.md'),
    ['---', 'title: Intro', 'related:', '  - {label: API, to: /api, icon: api}', '---', '', '# Intro', '', 'Gate site.', '', '## Diagram', '', '```mermaid', 'flowchart LR', '  A --> B', '```', '', '## More', '', 'Text.', ''].join('\n'),
  );
  writeFileSync(join(dir, 'src', 'pages', 'index.md'), '# Home\n\nGate site.\n');
  copyFileSync(openapi, join(dir, 'openapi', 'api.yaml'));
}
