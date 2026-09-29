// The API page turns the build-time Scalar configuration text back into an object (configuration.ts).
// JSON must be read without evaluating code, so /api works under a Content-Security-Policy without 'unsafe-eval'.
// "No code generation" is checked for real: a child Node process started with --disallow-code-generation-from-strings
// throws EvalError on eval / new Function exactly like a browser under such a policy.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importTs} from './helpers/import-ts.mjs';

const MODULE = 'packages/docusaurus-theme-tdocs/src/plugins/scalar-api-reference/configuration.ts';
const {parseConfiguration} = await importTs(MODULE);
const {default: scalarApiReference} = await importTs('packages/docusaurus-theme-tdocs/src/plugins/scalar-api-reference/index.ts');
const modulePath = fileURLToPath(new URL(`../${MODULE}`, import.meta.url));

/** Runs parseConfiguration(source) in a Node process where eval and new Function throw EvalError. */
function parseWithoutEval(source) {
  const child = `
    import {pathToFileURL} from 'node:url';
    const {parseConfiguration} = await import(pathToFileURL(process.argv[1]).href);
    let evalBlocked = false;
    try { new Function(''); } catch (error) { evalBlocked = error instanceof EvalError; }
    let text = '';
    for await (const chunk of process.stdin) text += chunk;
    let result;
    try { result = {value: parseConfiguration(text)}; }
    catch (error) { result = {error: {name: error.name, message: error.message, cause: error.cause?.name}}; }
    process.stdout.write(JSON.stringify({evalBlocked, ...result}));
  `;
  const run = spawnSync(process.execPath, ['--disallow-code-generation-from-strings', '--input-type=module', '--eval', child, modulePath], {
    input: source,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  // Without this the tests below would pass vacuously if the flag stopped blocking code generation.
  assert.equal(out.evalBlocked, true, 'the child process must refuse code generation from strings');
  return out;
}

// The real serializer (@scalar/docusaurus → serializeConfigToJs) behind the real wrapper plugin, as the site uses it.
const scratch = mkdtempSync(join(tmpdir(), 'scalar-configuration-'));
const spec = join(scratch, 'api.yaml');
writeFileSync(spec, 'openapi: 3.1.0\ninfo:\n  title: Minimal\n  version: v1\npaths: {}\n');
async function routeConfiguration(configuration) {
  const baseUrl = '/';
  const plugin = scalarApiReference({siteDir: scratch, baseUrl, siteConfig: {baseUrl, themeConfig: {}}}, {route: '/api', spec, configuration});
  const routes = [];
  await plugin.contentLoaded({content: await plugin.loadContent?.(), actions: {addRoute: (route) => routes.push(route), createData: async () => '', setGlobalData() {}}});
  return routes[0].configuration;
}

// ---------------------------------------------------------------- JSON: read without evaluating

test('a plain JSON object comes back as the same object', () => {
  assert.deepEqual(parseConfiguration('{"title":"TDocs","telemetry":false,"proxyUrl":""}'), {title: 'TDocs', telemetry: false, proxyUrl: ''});
});

test('nested arrays, unicode and a "</script>" text inside a string survive unchanged', () => {
  const value = {
    hiddenClients: {shell: ['wget', 'httpie'], js: []},
    title: 'Tài liệu API — 🚀 line',
    customCss: '.x::after { content: "</script><script>alert(1)</script>"; }',
  };
  assert.deepEqual(parseConfiguration(JSON.stringify(value, null, 2)), value);
});

test('the site configuration built by the real plugin is JSON and parses with code generation disabled', async () => {
  const source = await routeConfiguration({customCss: '.a { color: red; }'});
  const {value, error} = parseWithoutEval(source);
  assert.equal(error, undefined);
  assert.equal(value.content.info.title, 'Minimal');
  assert.equal(value.telemetry, false);
  assert.equal(value.proxyUrl, '');
  assert.deepEqual(value.agent, {disabled: true});
  assert.match(value.customCss, /^\.a \{ color: red; \}/);
});

// ---------------------------------------------------------------- empty input

test('an empty string is refused as empty, not parsed', () => {
  assert.throws(() => parseConfiguration(''), {name: 'TypeError', message: /configuration is empty or missing/});
});

test('whitespace only is refused as empty', () => {
  assert.throws(() => parseConfiguration(' \n\t  '), {name: 'TypeError', message: /configuration is empty or missing/});
});

test('a missing configuration (undefined) is refused as empty', () => {
  assert.throws(() => parseConfiguration(undefined), {name: 'TypeError', message: /configuration is empty or missing/});
});

// ---------------------------------------------------------------- function options: evaluated, only then

test('a configuration with a function option falls back to evaluation and the function works', () => {
  const value = parseConfiguration('{"a":1, "onBeforeRequest": (r) => r}');
  assert.equal(value.a, 1);
  assert.equal(typeof value.onBeforeRequest, 'function');
  const request = {url: 'https://example.test'};
  assert.equal(value.onBeforeRequest(request), request);
});

test('a function option passed through the real plugin comes back as a working function', async () => {
  const source = await routeConfiguration({onBeforeRequest: ({request}) => request.headers.set('X-From', 'docs')});
  assert.throws(() => JSON.parse(source), SyntaxError); // proves this case takes the evaluation path
  const value = parseConfiguration(source);
  assert.equal(value.content.info.title, 'Minimal');
  const headers = new Headers();
  value.onBeforeRequest({request: {headers}});
  assert.equal(headers.get('X-From'), 'docs');
});

test('a function option still sees `Scalar` and `element` by name, as with the code this replaced', () => {
  const Scalar = {version: 'test'};
  const element = {id: 'api'};
  const value = parseConfiguration('{"f": () => [Scalar, element]}', {Scalar, element});
  assert.deepEqual(value.f(), [Scalar, element]);
});

test('a trailing line comment after the object does not swallow the closing parenthesis', () => {
  assert.deepEqual(Object.keys(parseConfiguration('{"a": 1, "f": () => 2} // note')), ['a', 'f']);
});

test('with code generation disabled, a function option fails with a message naming unsafe-eval', () => {
  const {error} = parseWithoutEval('{"a":1, "onBeforeRequest": (r) => r}');
  assert.equal(error.name, 'Error');
  assert.match(error.message, /contains functions, which need 'unsafe-eval'/);
  assert.equal(error.cause, 'EvalError');
});

test('an error thrown while evaluating a function-valued configuration reaches the caller unchanged', () => {
  assert.throws(() => parseConfiguration('{"a": (() => { throw new RangeError("boom"); })()}'), {name: 'RangeError', message: 'boom'});
});

test('a SyntaxError thrown at run time by the configuration is not reported as malformed text', () => {
  assert.throws(() => parseConfiguration('{"a": JSON.parse("{"), "f": () => 1}'), (error) => {
    assert.equal(error.name, 'SyntaxError');
    assert.doesNotMatch(error.message, /neither JSON nor a JavaScript object/);
    return true;
  });
});

// ---------------------------------------------------------------- malformed or not an object

test('malformed text fails with a SyntaxError saying it is neither JSON nor a JavaScript object', () => {
  assert.throws(() => parseConfiguration('{"a":'), (error) => {
    assert.equal(error.name, 'SyntaxError');
    assert.match(error.message, /^scalar-api-reference: the Scalar configuration is neither JSON nor a JavaScript object: /);
    assert.equal(error.cause?.name, 'SyntaxError');
    return true;
  });
});

test('a JSON array is refused: Scalar is given one configuration object', () => {
  assert.throws(() => parseConfiguration('[{"a":1}]'), {name: 'TypeError', message: /must be an object, got an array/});
});

test('a JSON string is refused', () => {
  assert.throws(() => parseConfiguration('"{\\"a\\":1}"'), {name: 'TypeError', message: /must be an object, got a string/});
});

test('JSON null is refused', () => {
  assert.throws(() => parseConfiguration('null'), {name: 'TypeError', message: /must be an object, got null/});
});

test('JavaScript that evaluates to something other than an object is refused', () => {
  assert.throws(() => parseConfiguration('() => ({a: 1})'), {name: 'TypeError', message: /must be an object, got a function/});
});
