// Issue 0015: the Scalar wrapper plugin (src/plugins/scalar-api-reference) and what it leaves in build/.
// Unit tests run on the real plugin code; only Docusaurus' `actions.addRoute` is a collector, because that
// function belongs to Docusaurus and the plugin's job is to call it with the right route.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, posix, relative, sep, win32} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './helpers/import-ts.mjs';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const buildDir = join(siteDir, 'build');
const SCALAR_VERSION = '1.69.0';
const SCRIPT_BYTES = readFileSync(join(siteDir, 'node_modules/@scalar/api-reference/dist/browser/standalone.js'));

const {scriptPath, withTemplateDefaults, readOpenApiDocument, checkOptions, sitePath} = await importTs('src/plugins/scalar-api-reference/options.ts');
const {default: scalarApiReference} = await importTs('src/plugins/scalar-api-reference/index.ts');

const scratch = mkdtempSync(join(tmpdir(), 'scalar-0015-'));
const specFile = (name, text) => {
  const file = join(scratch, name);
  writeFileSync(file, text);
  return file;
};
const MINIMAL = 'openapi: 3.1.0\ninfo:\n  title: Minimal\n  version: v1\npaths: {}\n';

// ---------------------------------------------------------------- script path (A6, E5)

test('script path sits under the site root with the Scalar version in it', () => {
  assert.equal(scriptPath('/', SCALAR_VERSION), '/scalar/1.69.0/standalone.js');
});

test('E5: script path keeps a non-root baseUrl', () => {
  assert.equal(scriptPath('/sub/', SCALAR_VERSION), '/sub/scalar/1.69.0/standalone.js');
});

test('E5: a baseUrl without its trailing slash still yields one slash between parts', () => {
  assert.equal(scriptPath('/sub', SCALAR_VERSION), '/sub/scalar/1.69.0/standalone.js');
});

test('an empty version is refused instead of producing /scalar//standalone.js', () => {
  assert.throws(() => scriptPath('/', ''), /version/i);
});

// ---------------------------------------------------------------- template defaults (M4, Q4–Q6)

const OFF = {
  withDefaultFonts: false,
  telemetry: false,
  hideClientButton: true,
  proxyUrl: '',
  agent: {disabled: true},
};

// The defaults also carry look options since issue 0016 (tests/api-theme.test.mjs); here only the outbound switches.
const pick = (configuration) => Object.fromEntries(Object.keys(OFF).map((key) => [key, configuration[key]]));

test('no configuration → every outbound feature is off', () => {
  assert.deepEqual(pick(withTemplateDefaults(undefined)), OFF);
});

test('project values are kept alongside the defaults', () => {
  const configuration = withTemplateDefaults({title: 'X'});
  assert.equal(configuration.title, 'X');
  assert.deepEqual(pick(configuration), OFF);
});

test('a project may switch a default back on', () => {
  assert.equal(withTemplateDefaults({hideClientButton: false}).hideClientButton, false);
});

// Issue 0019: the button is on, and its requests go straight to the document's server.
test('0019 A9: the test-request button is on by default', () => {
  assert.equal(withTemplateDefaults(undefined).hideTestRequestButton, false);
});

test('0019 E6: a project hiding the test-request button keeps it hidden', () => {
  assert.equal(withTemplateDefaults({hideTestRequestButton: true}).hideTestRequestButton, true);
});

test('0019 A9: a project proxy replaces the empty default', () => {
  assert.equal(withTemplateDefaults({proxyUrl: 'https://proxy.example'}).proxyUrl, 'https://proxy.example');
});

test('agent settings merge instead of replacing: setting a key does not re-enable the agent', () => {
  assert.deepEqual(withTemplateDefaults({agent: {hideAddApi: true}}).agent, {disabled: true, hideAddApi: true});
});

test('an array configuration (several documents) is refused with a clear message', () => {
  assert.throws(() => withTemplateDefaults([{}, {}]), /one configuration object/i);
});

// ---------------------------------------------------------------- OpenAPI file (L3, E1)

test('a valid YAML document is parsed into an object', () => {
  const doc = readOpenApiDocument(specFile('ok.yaml', MINIMAL));
  assert.equal(doc.openapi, '3.1.0');
  assert.equal(doc.info.title, 'Minimal');
});

test('a JSON document is accepted too', () => {
  const doc = readOpenApiDocument(specFile('ok.json', JSON.stringify({openapi: '3.0.3', info: {title: 'J', version: '1'}, paths: {}})));
  assert.equal(doc.info.title, 'J');
});

test('E1: a missing file names the path', () => {
  const missing = join(scratch, 'nope.yaml');
  assert.throws(() => readOpenApiDocument(missing), (error) => error.message.includes(missing) && /not found/i.test(error.message));
});

test('E1: broken YAML names the path', () => {
  const file = specFile('broken.yaml', 'openapi: 3.1.0\ninfo: [unclosed\n');
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes(file) && /could not be parsed/i.test(error.message));
});

test('E1: an empty file names the path', () => {
  const file = specFile('empty.yaml', '');
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes(file) && /empty/i.test(error.message));
});

test('E1: a document without an `openapi` field names the path and the field', () => {
  const file = specFile('no-version.yaml', 'info:\n  title: T\n  version: v1\n');
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes(file) && /`openapi`/.test(error.message));
});

test('E1: a non-string `openapi` field is refused', () => {
  const file = specFile('number.yaml', 'openapi: 3\ninfo:\n  title: T\n  version: v1\n');
  assert.throws(() => readOpenApiDocument(file), /`openapi`/);
});

test('E1: a document without `info.title` is refused', () => {
  const file = specFile('no-title.yaml', 'openapi: 3.1.0\ninfo:\n  version: v1\n');
  assert.throws(() => readOpenApiDocument(file), /`info.title`/);
});

test('E1: a YAML list at the top level is refused', () => {
  const file = specFile('list.yaml', '- openapi: 3.1.0\n');
  assert.throws(() => readOpenApiDocument(file), /object/i);
});

// ---------------------------------------------------------------- $ref to another file (issue 0027)
// The page embeds one document; a `$ref` to another file is never loaded and the page renders empty groups.

const HEAD = 'openapi: 3.1.0\ninfo:\n  title: Refs\n  version: v1\n';

test('0027 A1: a $ref to another file deep in paths stops the read, naming the file, the ref, where it sits and how to fix it', () => {
  const file = specFile('ext-deep.yaml', `${HEAD}paths:\n  /users:\n    get:\n      $ref: './paths/x.yaml#/a'\n`);
  assert.throws(
    () => readOpenApiDocument(file),
    (error) =>
      error.message.includes(file) &&
      error.message.includes('/paths/~1users/get → ./paths/x.yaml#/a') &&
      /bundle/i.test(error.message),
  );
});

test('0027 A3: seven external refs → the first five are listed and the total is given', () => {
  const schemas = [1, 2, 3, 4, 5, 6, 7].map((n) => `    S${n}:\n      $ref: './s.yaml#/S${n}'\n`).join('');
  const file = specFile('ext-many.yaml', `${HEAD}paths: {}\ncomponents:\n  schemas:\n${schemas}`);
  assert.throws(
    () => readOpenApiDocument(file),
    (error) => (error.message.match(/ → /g) ?? []).length === 5 && error.message.includes('7 references') && !error.message.includes('./s.yaml#/S6'),
  );
});

test('0027 A4: references inside the same file, nested several levels, read normally', () => {
  const text = `${HEAD}paths:\n  /users:\n    get:\n      responses:\n        '200':\n          $ref: '#/components/responses/Ok'\ncomponents:\n  responses:\n    Ok:\n      description: ok\n      content:\n        application/json:\n          schema:\n            $ref: '#/components/schemas/User'\n  schemas:\n    User:\n      type: object\n      properties:\n        friend:\n          $ref: '#/components/schemas/User'\n`;
  const doc = readOpenApiDocument(specFile('internal.yaml', text));
  assert.equal(doc.components.schemas.User.properties.friend.$ref, '#/components/schemas/User');
});

test('0027 E1: a $ref to a URL stops the read', () => {
  const file = specFile('ext-url.yaml', `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Remote:\n      $ref: 'https://example.com/schemas.yaml#/Remote'\n`);
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes('https://example.com/schemas.yaml#/Remote'));
});

test('0027 E2: an empty $ref stops the read', () => {
  const file = specFile('ext-empty.yaml', `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Blank:\n      $ref: ''\n`);
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes('/components/schemas/Blank → '));
});

test('0027 E3: a Windows-style relative $ref stops the read', () => {
  const file = specFile('ext-windows.yaml', `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Win:\n      $ref: '.\\paths\\x.yaml'\n`);
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes('.\\paths\\x.yaml'));
});

test('0027 E4: an external $ref in a component nothing uses still stops the read', () => {
  const file = specFile('ext-unused.yaml', `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Unused:\n      $ref: './unused.yaml'\n`);
  assert.throws(() => readOpenApiDocument(file), (error) => error.message.includes('/components/schemas/Unused → ./unused.yaml'));
});

test('0027 E5: a $ref key holding a number is not a reference', () => {
  const doc = readOpenApiDocument(specFile('ref-number.yaml', `${HEAD}paths: {}\nx-data:\n  $ref: 5\n`));
  assert.equal(doc['x-data'].$ref, 5);
});

test('0027 E6: a $ref string inside `example` is sample data, not a reference', () => {
  const text = `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Link:\n      type: object\n      example:\n        $ref: './looks-like-a-file.yaml'\n`;
  assert.doesNotThrow(() => readOpenApiDocument(specFile('example-data.yaml', text)));
});

test('0027 E6: a $ref string inside the `value` of a named example is sample data', () => {
  const text = `${HEAD}paths:\n  /links:\n    get:\n      responses:\n        '200':\n          description: ok\n          content:\n            application/json:\n              examples:\n                one:\n                  value:\n                    $ref: './looks-like-a-file.yaml'\n`;
  assert.doesNotThrow(() => readOpenApiDocument(specFile('examples-value.yaml', text)));
});

test('0027 E6: a $ref string inside a schema `examples` list is sample data', () => {
  const text = `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Link:\n      type: object\n      examples:\n        - $ref: './looks-like-a-file.yaml'\n`;
  assert.doesNotThrow(() => readOpenApiDocument(specFile('schema-examples.yaml', text)));
});

test('0027 E6 limit: a named example that is itself an external $ref still stops the read', () => {
  const text = `${HEAD}paths:\n  /links:\n    get:\n      responses:\n        '200':\n          description: ok\n          content:\n            application/json:\n              examples:\n                one:\n                  $ref: './examples/one.yaml'\n`;
  assert.throws(() => readOpenApiDocument(specFile('examples-ref.yaml', text)), (error) => error.message.includes('./examples/one.yaml'));
});

test('0027 E6 limit: a schema property named `example` is a schema, so its external $ref stops the read', () => {
  const text = `${HEAD}paths: {}\ncomponents:\n  schemas:\n    Holder:\n      type: object\n      properties:\n        example:\n          $ref: './example-schema.yaml'\n`;
  assert.throws(
    () => readOpenApiDocument(specFile('property-named-example.yaml', text)),
    (error) => error.message.includes('/components/schemas/Holder/properties/example → ./example-schema.yaml'),
  );
});

test('0027 E7: a JSON document with an external $ref stops the read', () => {
  const json = {openapi: '3.0.3', info: {title: 'J', version: '1'}, paths: {'/a': {$ref: './a.json'}}};
  assert.throws(() => readOpenApiDocument(specFile('ext.json', JSON.stringify(json))), (error) => error.message.includes('/paths/~1a → ./a.json'));
});

test('0027 E8: a YAML alias that contains itself does not hang the read', () => {
  const text = `${HEAD}paths: {}\nx-loop: &loop\n  again: *loop\n`;
  const doc = readOpenApiDocument(specFile('alias-loop.yaml', text));
  assert.equal(doc.info.title, 'Refs');
});

// ---------------------------------------------------------------- plugin options (wrong type)

test('valid options come back unchanged', () => {
  assert.deepEqual(checkOptions({route: '/api', spec: 'a.yaml'}), {route: '/api', spec: 'a.yaml'});
});

test('missing options object is refused', () => {
  assert.throws(() => checkOptions(undefined), /options must be an object/);
});

test('options given as an array are refused', () => {
  assert.throws(() => checkOptions(['/api']), /options must be an object/);
});

test('a missing `spec` names the option', () => {
  assert.throws(() => checkOptions({route: '/api'}), /`spec`/);
});

test('a blank `route` names the option', () => {
  assert.throws(() => checkOptions({route: '  ', spec: 'a.yaml'}), /`route`/);
});

test('a `route` without a leading slash is refused', () => {
  assert.throws(() => checkOptions({route: 'api', spec: 'a.yaml'}), /start with "\/"/);
});

// ---------------------------------------------------------------- plugin (L1, E1, E5, E7)

const context = (baseUrl = '/') => ({
  siteDir: scratch,
  baseUrl,
  siteConfig: {baseUrl, themeConfig: {navbar: {items: [{label: 'API', to: '/api'}]}}},
});

async function routesOf(plugin) {
  const routes = [];
  const content = await plugin.loadContent?.();
  await plugin.contentLoaded({content, actions: {addRoute: (route) => routes.push(route), createData: async () => '', setGlobalData() {}}});
  return routes;
}

test('L1: the plugin adds no navbar link of its own', async () => {
  const ctx = context();
  await routesOf(scalarApiReference(ctx, {route: '/api', spec: specFile('nav.yaml', MINIMAL)}));
  assert.deepEqual(ctx.siteConfig.themeConfig.navbar.items, [{label: 'API', to: '/api'}]);
});

test('E7: the plugin injects no script tag into every page', () => {
  const plugin = scalarApiReference(context(), {route: '/api', spec: specFile('tags.yaml', MINIMAL)});
  assert.equal(plugin.injectHtmlTags, undefined);
});

test('one exact route at the configured path, rendered by the template component, carrying the script path', async () => {
  const [route, ...rest] = await routesOf(scalarApiReference(context(), {route: '/api', spec: specFile('route.yaml', MINIMAL)}));
  assert.equal(rest.length, 0);
  assert.equal(route.path, '/api');
  assert.equal(route.exact, true);
  assert.match(route.component.split(sep).join('/'), /src\/plugins\/scalar-api-reference\/ApiReference\.tsx$/);
  assert.equal(route.scalarScript, '/scalar/1.69.0/standalone.js');
});

// ---------------------------------------------------------------- route component path (no machine path in the bundle)

// Docusaurus writes the route component's module path into the public main.<hash>.js as given.
test('in this site the route component is the @site path of the template component, not an absolute path', async () => {
  const [route] = await routesOf(scalarApiReference({...context(), siteDir}, {route: '/api', spec: specFile('site-path.yaml', MINIMAL)}));
  assert.equal(route.component, '@site/src/plugins/scalar-api-reference/ApiReference.tsx');
});

test('sitePath: a file inside the site becomes @site/ plus its forward-slash path (Windows rules)', () => {
  assert.equal(sitePath('C:/site/src/A.tsx', 'C:/site', win32), '@site/src/A.tsx');
});

test('sitePath: a file outside the site on the same drive becomes @site/../… (Windows rules)', () => {
  assert.equal(sitePath('C:/repo/node_modules/theme/A.tsx', 'C:/repo/apps/docs', win32), '@site/../../node_modules/theme/A.tsx');
});

test('sitePath: a file on another drive has no relative path and is passed through unchanged (Windows rules)', () => {
  assert.equal(sitePath('D:/store/theme/A.tsx', 'C:/site', win32), 'D:/store/theme/A.tsx');
});

test('sitePath: inside and outside the site under POSIX rules', () => {
  assert.equal(sitePath('/work/site/src/A.tsx', '/work/site', posix), '@site/src/A.tsx');
  assert.equal(sitePath('/work/node_modules/theme/A.tsx', '/work/site', posix), '@site/../node_modules/theme/A.tsx');
});

test('sitePath: a site folder given with a trailing separator gives the same result', () => {
  assert.equal(sitePath('/work/site/src/A.tsx', '/work/site/', posix), '@site/src/A.tsx');
  assert.equal(sitePath('C:/site/src/A.tsx', 'C:/site/', win32), '@site/src/A.tsx');
});

test('the route carries the document and the outbound-off defaults in its configuration', async () => {
  const [route] = await routesOf(scalarApiReference(context(), {route: '/api', spec: specFile('config.yaml', MINIMAL)}));
  // The configuration is JavaScript source (Scalar serializes it so function options survive); plain data reads as JSON.
  const configuration = JSON.parse(route.configuration);
  assert.equal(configuration.content.info.title, 'Minimal');
  assert.equal(configuration.telemetry, false);
  assert.equal(configuration.withDefaultFonts, false);
  assert.equal(configuration.hideClientButton, true);
  assert.equal(configuration.hideTestRequestButton, false);
  assert.equal(configuration.proxyUrl, '');
  assert.deepEqual(configuration.agent, {disabled: true});
});

test('0027 A2: the plugin refuses a document with an external $ref when it is created, before any route exists', () => {
  const spec = specFile('plugin-ext.yaml', `openapi: 3.1.0\ninfo:\n  title: P\n  version: v1\npaths:\n  /a:\n    $ref: './a.yaml'\n`);
  assert.throws(() => scalarApiReference(context(), {route: '/api', spec}), (error) => error.message.includes('/paths/~1a → ./a.yaml'));
});

test('E5: under baseUrl /sub/ both the route and the script path carry the prefix', async () => {
  const [route] = await routesOf(scalarApiReference(context('/sub/'), {route: '/api', spec: specFile('sub.yaml', MINIMAL)}));
  assert.equal(route.path, '/sub/api');
  assert.equal(route.scalarScript, '/sub/scalar/1.69.0/standalone.js');
});

test('E1: a broken document stops the plugin while the config loads, naming the file', () => {
  const file = specFile('stop.yaml', 'nothing: here\n');
  assert.throws(() => scalarApiReference(context(), {route: '/api', spec: file}), (error) => error.message.includes(file));
});

test('the spec path is resolved against the site folder', async () => {
  specFile('relative.yaml', MINIMAL);
  const [route] = await routesOf(scalarApiReference(context(), {route: '/api', spec: 'relative.yaml'}));
  assert.equal(JSON.parse(route.configuration).content.info.title, 'Minimal');
});

test('postBuild copies the script byte for byte under the versioned path', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'scalar-0015-out-'));
  await scalarApiReference(context(), {route: '/api', spec: specFile('copy.yaml', MINIMAL)}).postBuild({outDir});
  assert.ok(readFileSync(join(outDir, 'scalar', SCALAR_VERSION, 'standalone.js')).equals(SCRIPT_BYTES));
});

test('the dev server serves the same folder at the same versioned path', () => {
  const config = scalarApiReference(context('/sub/'), {route: '/api', spec: specFile('dev.yaml', MINIMAL)}).configureWebpack({}, false);
  const [entry] = config.devServer.static;
  assert.equal(entry.publicPath, '/sub/scalar/1.69.0/');
  assert.ok(existsSync(join(entry.directory, 'standalone.js')));
});

test('the server bundle gets no dev-server change', () => {
  const plugin = scalarApiReference(context(), {route: '/api', spec: specFile('server.yaml', MINIMAL)});
  assert.deepEqual(plugin.configureWebpack({}, true), {});
});

// ---------------------------------------------------------------- the real build (A1, A8, E7, R3)

function requireBuild() {
  assert.ok(existsSync(join(buildDir, 'index.html')), 'build/index.html missing — run `npm run build` first');
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

test('A1: both Scalar packages are pinned exactly', () => {
  const pkg = JSON.parse(readFileSync(join(siteDir, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['@scalar/docusaurus'], '0.8.40');
  assert.equal(pkg.dependencies['@scalar/api-reference'], SCALAR_VERSION);
});

test('A8: the API page is no longer the placeholder', () => {
  requireBuild();
  const html = readFileSync(join(buildDir, 'api', 'index.html'), 'utf8');
  assert.ok(!html.includes('This page is a placeholder'));
});

test('A6: the build ships the pinned script, byte for byte', () => {
  requireBuild();
  assert.ok(readFileSync(join(buildDir, 'scalar', SCALAR_VERSION, 'standalone.js')).equals(SCRIPT_BYTES));
});

test('E7: no built HTML page loads the Scalar script or anything from a CDN', () => {
  requireBuild();
  const offenders = walk(buildDir)
    .filter((file) => file.endsWith('.html'))
    .filter((file) => /standalone\.js|cdn\.jsdelivr|fonts\.scalar\.com/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(buildDir, file).split(sep).join('/'));
  assert.deepEqual(offenders, []);
});

test('R3: the template plugin never names TDocs or a sample endpoint', () => {
  const dir = join(siteDir, 'src', 'plugins', 'scalar-api-reference');
  const offenders = readdirSync(dir).filter((name) => /tdocs|\/users|openapi\/tdocs/i.test(readFileSync(join(dir, name), 'utf8')));
  assert.deepEqual(offenders, []);
});
