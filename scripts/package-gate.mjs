// `npm run package:gate` — the check before publishing docusaurus-theme-tdocs (story "package-theme-npm", member 50).
// Packs the package exactly as npm would publish it, installs the .tgz into blank Docusaurus sites (npm, then pnpm),
// builds them, and checks what a real project would get. Also runs `npm publish --dry-run`: nothing is sent.
// After publishing, `--from-registry` skips packing and installs the version in package.json from the npm registry.
//
//   node scripts/package-gate.mjs [--only npm|pnpm] [--keep] [--from-registry]
//
// Work folder: <os temp>/tdocs-gate (short on purpose: pnpm on Windows failed at a 135-character project path).
// Takes a few minutes; installs come from the npm cache when it has the packages.
import {spawnSync} from 'node:child_process';
import {mkdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkBuild, checkTarballFiles, declaredCustomProperties, runSteps, writeBlankSite} from './package-gate-lib.mjs';

const siteDir = fileURLToPath(new URL('..', import.meta.url));
const packageDir = join(siteDir, 'packages', 'docusaurus-theme-tdocs');
const work = join(tmpdir(), 'tdocs-gate');
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined;
const managers = ['npm', 'pnpm'].filter((m) => !only || m === only);
const fromRegistry = args.includes('--from-registry');
const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
// Every token the package declares must reach the bundle: tokens-dark.css alone also declares the brand colours.
const tokenNames = declaredCustomProperties(readFileSync(join(packageDir, 'src', 'css', 'tokens.css'), 'utf8'));
// @swc/html (under @docusaurus/faster) at the version this repository's lockfile tests. Measured 2026-09-29: 1.16.12,
// released that day, failed every build on a Windows machine whose %LOCALAPPDATA% grants modify rights to another
// account ("ERR_SWC_NATIVE_CACHE … DACL grants replacement rights"); 1.16.2 built. The gate checks this package, not
// today's SWC release. Drop the pin once a newer @swc/html builds here.
const lock = JSON.parse(readFileSync(join(siteDir, 'package-lock.json'), 'utf8'));
const overrides = {'@swc/html': lock.packages['node_modules/@swc/html'].version};

/** Runs a command (through the shell, so npm.cmd / pnpm.cmd resolve on Windows); throws with its output on failure. */
function run(command, cwd, env = {}) {
  const result = spawnSync(command, {cwd, shell: true, encoding: 'utf8', env: {...process.env, ...env}, maxBuffer: 64 * 1024 * 1024});
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim().split('\n').slice(-25).join('\n');
    throw new Error(`\`${command}\` exited ${result.status} in ${cwd}\n${output}`);
  }
  return result.stdout ?? '';
}

function expectNoProblems(what, problems) {
  if (problems.length > 0) throw new Error(`${what}:\n  - ${problems.join('\n  - ')}`);
  console.log(`  ${what}: ok`);
}

let tgz;
const clean = ['clean work folder', () => {
  rmSync(work, {recursive: true, force: true});
  mkdirSync(work, {recursive: true});
}];
const steps = fromRegistry ? [clean] : [
  clean,
  ['build the package', () => run('node scripts/build.mjs', packageDir)],
  ['pack', () => {
    const [packed] = JSON.parse(run(`npm pack --json --pack-destination "${work}"`, packageDir));
    tgz = join(work, packed.filename);
    console.log(`  ${packed.filename}: ${packed.entryCount} files, ${(packed.size / 1024).toFixed(0)} KB packed, ${(packed.unpackedSize / 1024).toFixed(0)} KB unpacked`);
    expectNoProblems('tarball files', checkTarballFiles(packed.files.map((f) => f.path)));
  }],
  ['npm publish --dry-run', () => {
    const output = run('npm publish --dry-run 2>&1', packageDir);
    if (!output.includes(`${pkg.name}@${pkg.version}`)) throw new Error(`dry run did not name ${pkg.name}@${pkg.version}:\n${output.slice(-2000)}`);
    console.log(`  would publish ${pkg.name}@${pkg.version}`);
  }],
];

for (const manager of managers) {
  const dir = join(work, manager);
  const exec = manager === 'npm' ? 'npx' : 'pnpm exec';
  steps.push(
    [`${manager}: write a blank site`, () => writeBlankSite(dir, {tgz, version: fromRegistry ? pkg.version : undefined, openapi: join(siteDir, 'openapi', 'tdocs.yaml'), manager, overrides})],
    [`${manager}: install`, () => {
      console.log(`  ${manager} ${run(`${manager} --version`, dir).trim()}`);
      // Cached registry metadata does not know a version published minutes ago: no --prefer-offline then.
      const offline = fromRegistry ? '' : ' --prefer-offline';
      run(manager === 'npm' ? `npm install${offline} --no-audit --no-fund` : `pnpm install${offline}`, dir);
    }],
    [`${manager}: typecheck the site config`, () => run(`${exec} tsc -p tsconfig.json`, dir)],
    [`${manager}: build`, () => {
      run(`${exec} docusaurus build`, dir);
      expectNoProblems(`${manager} build`, checkBuild(join(dir, 'build'), {siteDir: dir, tokenNames}));
    }],
  );
  if (manager === 'npm') {
    steps.push([`${manager}: build under baseUrl /sub/`, () => {
      run(`${exec} docusaurus clear`, dir);
      run(`${exec} docusaurus build`, dir, {GATE_BASE_URL: '/sub/'});
      expectNoProblems(`${manager} build under /sub/`, checkBuild(join(dir, 'build'), {siteDir: dir, baseUrl: '/sub/', tokenNames}));
    }]);
  }
}

try {
  const done = await runSteps(steps, (line) => console.log(line));
  console.log(`\npackage gate: passed (${done.length} steps) — ${pkg.name}@${pkg.version} ${fromRegistry ? 'installs from the npm registry and builds' : 'is ready to publish'}`);
  if (!args.includes('--keep')) rmSync(work, {recursive: true, force: true});
} catch (error) {
  console.error(`\n${error.message}`);
  console.error(`work folder kept for inspection: ${work}`);
  process.exit(1);
}
