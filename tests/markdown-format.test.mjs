// `.md` files are read as plain Markdown (CommonMark), `.mdx` files as MDX — `markdown.format: 'detect'`.
// A project adopting the template usually brings Markdown written for GitHub: text like `<24h` or an autolink
// `<http://…>` is valid Markdown but a syntax error in MDX, and one such file stops the whole build
// (measured 2026-09-17: 2 of 29 files of an existing docs folder). `.mdx` pages must keep their components.
//
// Chain under test, all real: the site config as Docusaurus loads it → Docusaurus' own choice of format for a file
// → the MDX compiler the build uses (a dependency of @docusaurus/mdx-loader).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compile} from '@mdx-js/mdx';

const require = createRequire(import.meta.url);
const {loadSiteConfig} = require('@docusaurus/core/lib/server/config.js');
const {getFormat} = require('@docusaurus/mdx-loader/lib/format.js');

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const {siteConfig} = await loadSiteConfig({siteDir});

/** Compiles `text` the way the build compiles a file named `fileName` in content/ (no `format` front matter). */
async function compileAs(fileName, text) {
  const format = getFormat({filePath: join(siteDir, 'content', fileName), frontMatterFormat: undefined, markdownConfigFormat: siteConfig.markdown.format});
  return String(await compile(text, {format}));
}

test('a .md file with "<" before a digit builds, and the text stays as written', async () => {
  const out = await compileAs('refunds.md', 'Phí hoàn: <24h 0%.');
  assert.ok(out.includes('children: "Phí hoàn: <24h 0%."'), out);
});

test('a .md file with an autolink builds into a real link', async () => {
  const out = await compileAs('queue.md', 'Quản trị: <http://localhost:15672> (guest).');
  assert.ok(out.includes('href: "http://localhost:15672"'), out);
});

test('a .mdx file still renders a component, not its tag as text', async () => {
  const out = await compileAs('introduction.mdx', '<Callout title="x">Nội dung</Callout>');
  assert.ok(out.includes('_jsx(Callout, {'), out);
});
