/** The footer GitHub link, read from `customFields.githubUrl`; anything but a non-blank string means "no link". */
export function getGithubUrl(customFields: unknown): string | undefined {
  if (!customFields || typeof customFields !== 'object') return undefined;
  const value = (customFields as {githubUrl?: unknown}).githubUrl;
  if (typeof value !== 'string') return undefined;
  const url = value.trim();
  return url === '' ? undefined : url;
}
