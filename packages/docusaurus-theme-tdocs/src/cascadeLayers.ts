// With cascade layers on (`future.v4`), Docusaurus puts Infima and its themes in `@layer docusaurus.*` and the theme's
// CSS beats them because it is unlayered. That only holds when every browser the site targets understands `@layer`:
// otherwise the CSS minifier (LightningCSS under @docusaurus/faster) rewrites the layers into heavy selectors
// (`:root:not(#\#):not(#\#)`) and Infima wins — the body font fell back to the system font on a site without a
// browserslist (measured 2026-09-29, story "package-theme-npm", issue 10). This check stops the build instead.
import {createRequire} from 'node:module';
import browserslist from 'browserslist';

const require = createRequire(import.meta.url);
type Stats = Record<string, Record<string, string>>;
const {feature} = require('caniuse-lite') as {feature: (data: unknown) => {stats: Stats}};
const support: Stats = feature(require('caniuse-lite/data/features/css-cascade-layers.js')).stats;

/** The template's own browserslist, suggested in the error message. */
export const SUGGESTED_BROWSERSLIST = ['>0.5%', 'not dead', 'not op_mini all'];

/** Browsers (as browserslist names them, e.g. `op_mini all`) that the queries target but that lack cascade layers. */
export function browsersWithoutCascadeLayers(queries: string | readonly string[] | undefined): string[] {
  const browsers = browserslist(queries === undefined ? browserslist.defaults : [queries].flat());
  return browsers.filter((browser) => {
    const [name, version] = browser.split(' ');
    return !support[name]?.[version]?.startsWith('y');
  });
}

type Future = {v4?: boolean | {useCssCascadeLayers?: boolean}} | undefined;

/** Stops the build when cascade layers are on and the site's production browserslist includes browsers without them. */
export function checkCascadeLayerTargets(siteDir: string, future: Future): void {
  const v4 = future?.v4;
  const layersOn = v4 === true || (typeof v4 === 'object' && v4?.useCssCascadeLayers === true);
  if (!layersOn) return;
  const queries = browserslist.loadConfig({path: siteDir, env: 'production'});
  const missing = browsersWithoutCascadeLayers(queries);
  if (missing.length === 0) return;
  const listed = missing.slice(0, 5).join(', ') + (missing.length > 5 ? `, … (${missing.length} in all)` : '');
  throw new Error(
    `docusaurus-theme-tdocs: this site builds with CSS cascade layers (future.v4), but ${
      queries ? 'its browserslist' : 'it has no browserslist, so the defaults apply, which'
    } include${queries ? 's' : ''} browsers without them: ${listed}.\n` +
      'The CSS minifier then rewrites the layers and Infima overrides the theme (fonts, colours).\n' +
      `Add to the site's package.json: "browserslist": {"production": ${JSON.stringify(SUGGESTED_BROWSERSLIST)}, ` +
      '"development": ["last 3 chrome version", "last 3 firefox version", "last 5 safari version"]}',
  );
}
