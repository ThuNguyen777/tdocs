/**
 * The GitHub link, read from the theme's global data (`usePluginData('docusaurus-theme-tdocs')`, filled from the
 * `githubUrl` option); anything but a non-blank string means "no link".
 */
export function getGithubUrl(pluginData: unknown): string | undefined {
  if (!pluginData || typeof pluginData !== 'object') return undefined;
  const value = (pluginData as {githubUrl?: unknown}).githubUrl;
  if (typeof value !== 'string') return undefined;
  const url = value.trim();
  return url === '' ? undefined : url;
}
