// Build-time rules of the Scalar wrapper plugin (issue 0015). Kept free of Docusaurus imports so node:test can load it.
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parse} from 'yaml';

type Configuration = Record<string, unknown>;

const isObject = (value: unknown): value is Configuration => typeof value === 'object' && value !== null && !Array.isArray(value);

export type ScalarApiReferenceOptions = {
  /** Page path without baseUrl, e.g. `/api`. */
  route: string;
  /** OpenAPI document (YAML or JSON), relative to the site folder. */
  spec: string;
  /** Scalar configuration; `content` is filled from `spec`. */
  configuration?: Record<string, unknown>;
  /** Sidebar row id suffix (the URL hash without `#`, e.g. `tag/<tag-slug>`) → icon file name in src/icons. */
  sidebarIcons?: Record<string, string>;
};

/** Docusaurus hands plugin options over untyped; a typo in the site config should fail with the option's name. */
export function checkOptions(raw: unknown): ScalarApiReferenceOptions {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('scalar-api-reference: options must be an object like {route: "/api", spec: "openapi/api.yaml"}');
  }
  const options = raw as Record<string, unknown>;
  for (const key of ['route', 'spec'] as const) {
    if (typeof options[key] !== 'string' || !(options[key] as string).trim()) {
      throw new Error(`scalar-api-reference: option \`${key}\` must be a non-empty string`);
    }
  }
  if (!(options.route as string).startsWith('/')) throw new Error('scalar-api-reference: option `route` must start with "/"');
  if (options.sidebarIcons !== undefined && !isObject(options.sidebarIcons)) {
    throw new Error('scalar-api-reference: option `sidebarIcons` must be an object like {"tag/<tag-slug>": "<icon file name>"}');
  }
  return options as ScalarApiReferenceOptions;
}

/** Where the self-hosted renderer is served. The version is in the path so a Scalar upgrade never hits a stale browser cache. */
export function scriptPath(baseUrl: string, version: string): string {
  if (!version) throw new Error('scalar-api-reference: the @scalar/api-reference version is empty');
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}scalar/${version}/standalone.js`;
}

/**
 * Every Scalar feature that talks to a server other than the site's own is off unless the project turns it back on:
 * Google-hosted fonts from fonts.scalar.com, usage telemetry, the client.scalar.com button, and the AI agent (which
 * calls api.scalar.com on load — notes 0015, probe inside the real site).
 *
 * The test-request button is on (issue 0019): its requests go to the document's own server. `proxyUrl: ''` pins that —
 * Scalar 1.69.0 already sends directly on this page, but falls back to proxy.scalar.com when the option is undefined
 * in its `web` layout, and the proxy would see the reader's API key (notes 0019).
 */
const OUTBOUND_OFF = {
  withDefaultFonts: false,
  telemetry: false,
  hideClientButton: true,
  hideTestRequestButton: false,
  proxyUrl: '',
  agent: {disabled: true},
};

/** Code sample targets Scalar 1.69.0 ships besides shell, js, python and go (read from its bundle, notes 0016). */
const OTHER_TARGETS = ['c', 'clojure', 'csharp', 'dart', 'fsharp', 'http', 'java', 'julia', 'kotlin', 'node', 'objc', 'ocaml', 'php', 'powershell', 'r', 'ruby', 'rust', 'swift'];

/**
 * The template look (issue 0016): what the API mockup does not show is off, and code samples are the mockup's four
 * languages with one client each — curl, fetch, requests, Go's net/http. Kept `operationTitleSource: 'summary'`
 * (Scalar's default): `path` rewrites only the sidebar, into near-identical rows (notes 0016, step S1).
 */
const TEMPLATE_LOOK = {
  hideSearch: true,
  hideModels: true,
  documentDownloadType: 'none',
  showDeveloperTools: 'never',
  defaultHttpClient: {targetKey: 'shell', clientKey: 'curl'},
  hiddenClients: {
    ...Object.fromEntries(OTHER_TARGETS.map((target) => [target, true])),
    shell: ['wget', 'httpie'],
    js: ['axios', 'ofetch', 'jquery', 'xhr'],
    python: ['python3', 'aiohttp', 'httpx_sync', 'httpx_async'],
  },
};

const TEMPLATE_DEFAULTS = {...OUTBOUND_OFF, ...TEMPLATE_LOOK};

export function withTemplateDefaults(configuration: unknown): Configuration {
  if (Array.isArray(configuration)) {
    throw new Error('scalar-api-reference: pass one configuration object; several documents on one page are not supported');
  }
  const project = (configuration ?? {}) as Configuration;
  return {
    ...TEMPLATE_DEFAULTS,
    ...project,
    agent: {...TEMPLATE_DEFAULTS.agent, ...(project.agent as Configuration | undefined)},
  };
}

/** Reads and checks the OpenAPI document at build time, so a broken file stops the build instead of rendering a blank page. */
export function readOpenApiDocument(file: string): Configuration {
  if (!existsSync(file)) throw new Error(`scalar-api-reference: OpenAPI document not found: ${file}`);
  const text = readFileSync(file, 'utf8');
  if (!text.trim()) throw new Error(`scalar-api-reference: OpenAPI document is empty: ${file}`);

  let document: unknown;
  try {
    document = parse(text);
  } catch (error) {
    throw new Error(`scalar-api-reference: OpenAPI document could not be parsed: ${file}\n${(error as Error).message}`);
  }
  if (!isObject(document)) throw new Error(`scalar-api-reference: OpenAPI document must be an object at the top level: ${file}`);
  if (typeof document.openapi !== 'string') throw new Error(`scalar-api-reference: \`openapi\` version string missing: ${file}`);
  if (!isObject(document.info) || typeof document.info.title !== 'string') {
    throw new Error(`scalar-api-reference: \`info.title\` missing: ${file}`);
  }
  // The page embeds this one document: a reference to another file is never loaded, and Scalar renders empty tag
  // groups without any error (issue 0027, measured on a 48-reference multi-file document).
  const refs = externalRefs(document);
  if (refs.length > 0) {
    const listed = refs.slice(0, MAX_LISTED_REFS).map(([pointer, ref]) => `  ${pointer || '/'} → ${ref}`).join('\n');
    throw new Error(
      `scalar-api-reference: OpenAPI document points to other files, which the API page cannot load: ${file}\n` +
        `${refs.length} ${refs.length === 1 ? 'reference' : 'references'} outside the file` +
        `${refs.length > MAX_LISTED_REFS ? `, first ${MAX_LISTED_REFS}` : ''}:\n${listed}\n` +
        'Bundle the document into one file first (e.g. `redocly bundle <file> -o <bundle>`) and point `spec` at the bundle.',
    );
  }
  return document;
}

/**
 * Title and description of the API page (browser tab, search results), from the document's `info`. The description is
 * `info.summary` when there is one, else the first paragraph of `info.description` without its Markdown marks.
 */
export function pageMetadata(document: Configuration): {pageTitle?: string; pageDescription?: string} {
  const info = isObject(document.info) ? document.info : {};
  const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined);
  return {pageTitle: text(info.title), pageDescription: text(info.summary) ?? firstParagraph(text(info.description))};
}

function firstParagraph(markdown = ''): string | undefined {
  const paragraphs = markdown
    .replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '') // code blocks
    .replace(/^#{1,6}\s.*$/gm, '') // headings
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links → their text
        .replace(/<[^>]+>/g, '')
        .replace(/\*+|`+|__/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    );
  return paragraphs.find((paragraph) => paragraph !== '');
}

const MAX_LISTED_REFS = 5;

/** One JSON Pointer segment (RFC 6901), the syntax `$ref` itself uses: `/a/b` → `~1a~1b`. */
const pointerSegment = (key: string) => key.replace(/~/g, '~0').replace(/\//g, '~1');

/** Maps whose keys are schema names: an entry called `example` there is a schema, not sample data. */
const SCHEMA_NAME_MAPS = new Set(['properties', 'patternProperties']);

/**
 * Every `$ref` pointing outside the document, as [JSON Pointer of the object holding it, the reference].
 * Sample data is not read: `example`, the items of an `examples` list, and the `value` of each named example.
 */
export function externalRefs(document: unknown): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  const seen = new WeakSet<object>(); // a YAML alias can make an object contain itself
  const walk = (node: unknown, pointer: string, parentKey: string | undefined): void => {
    if (typeof node !== 'object' || node === null || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${pointer}/${index}`, parentKey));
      return;
    }
    const keysAreSchemaNames = parentKey !== undefined && SCHEMA_NAME_MAPS.has(parentKey);
    for (const [key, value] of Object.entries(node)) {
      const here = `${pointer}/${pointerSegment(key)}`;
      if (key === '$ref' && typeof value === 'string') {
        if (!value.startsWith('#')) found.push([pointer, value]);
      } else if (!keysAreSchemaNames && key === 'example') {
        // sample data
      } else if (!keysAreSchemaNames && key === 'examples') {
        // A list is sample data; a map holds named examples whose `value` is sample data but which may be a `$ref`.
        if (isObject(value)) {
          for (const [name, example] of Object.entries(value)) {
            if (!isObject(example)) continue;
            const {value: _sample, ...rest} = example;
            walk(rest, `${here}/${pointerSegment(name)}`, name);
          }
        }
      } else {
        walk(value, here, key);
      }
    }
  };
  walk(document, '', undefined);
  return found;
}

/** Row ids look like `api-1/tag/<tag-slug>` or `api-1/description/introduction`; anything else could escape the selector. */
const SIDEBAR_ID = /^[\w-]+(\/[\w{}.-]+)*$/;

/**
 * CSS giving sidebar rows an icon from the template's pack. Keys come from the project config, so the theme layer never
 * names a tag. Rows are matched on the end of Scalar's `data-sidebar-id`; the icon is inlined as a mask so it takes the
 * row's text colour. Size and placement live in layout-api.css.
 */
export function sidebarIconCss(icons: unknown, iconDir: string): string {
  if (icons === undefined) return '';
  if (!isObject(icons)) throw new Error('scalar-api-reference: option `sidebarIcons` must be an object like {"tag/<tag-slug>": "<icon file name>"}');
  const pack = existsSync(iconDir) ? new Set(readdirSync(iconDir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4))) : new Set<string>();
  return Object.entries(icons)
    .map(([key, name]) => {
      if (!SIDEBAR_ID.test(key)) throw new Error(`scalar-api-reference: "${key}" is not a sidebar id (expected e.g. "tag/<tag-slug>")`);
      if (typeof name !== 'string' || !pack.has(name)) {
        throw new Error(`scalar-api-reference: Unknown icon "${String(name)}" for "${key}": use a file name from ${iconDir}`);
      }
      const data = readFileSync(join(iconDir, `${name}.svg`)).toString('base64');
      const row = `.scalar-app.scalar-api-reference li[data-sidebar-id$="/${key}"]`;
      return `${row} > a::before, ${row} > div > a::before { content: ""; mask-image: url("data:image/svg+xml;base64,${data}"); }`;
    })
    .join('\n');
}
