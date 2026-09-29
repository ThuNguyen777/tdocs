// Imports a theme-layer `.ts` helper into a `node:test` file.
// Node 22 strips the types itself; the only noise is a MODULE_TYPELESS_PACKAGE_JSON warning, because
// website/package.json has no "type" (adding one would change how Docusaurus loads the config).
// That single warning code is dropped; every other warning still prints.
const originalEmitWarning = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  const code = typeof rest[0] === 'object' ? rest[0]?.code : rest[1];
  if (code === 'MODULE_TYPELESS_PACKAGE_JSON') return;
  return originalEmitWarning.call(this, warning, ...rest);
};

export const importTs = (pathFromWebsite) => import(new URL(`../../${pathFromWebsite}`, import.meta.url).href);
