// Builds lib/ from src/: a clean lib/, tsc for code and type declarations, then every other file (CSS, SVG, images,
// JSON) copied as it is. TypeScript is resolved from the nearest node_modules, so this runs inside the example site
// and in any checkout that installed the package's dev tools.
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, readdirSync, rmSync, statSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, 'src');
const lib = join(root, 'lib');
const CODE = /\.(ts|tsx)$/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

rmSync(lib, {recursive: true, force: true});

const tsc = createRequire(join(root, 'package.json')).resolve('typescript/bin/tsc');
const run = spawnSync(process.execPath, [tsc, '-p', join(root, 'tsconfig.json')], {stdio: 'inherit'});
if (run.status !== 0) process.exit(run.status ?? 1);

let copied = 0;
for (const file of walk(src).filter((f) => !CODE.test(f))) {
  const target = join(lib, relative(src, file));
  mkdirSync(dirname(target), {recursive: true});
  cpSync(file, target);
  copied++;
}
console.log(`docusaurus-theme-tdocs: lib/ built, ${copied} non-code files copied`);
