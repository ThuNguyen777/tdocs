export type RelatedLink = {label: string; to: string; icon?: string};

const text = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

/**
 * Reads the `related` front matter of a doc page. Anything that is not a list gives no links; an entry
 * without a usable label or target is skipped; an icon that is not in `knownIcons` is dropped but the
 * link stays (a typo in an icon name must not lose the link).
 */
export function toRelatedLinks(value: unknown, knownIcons: ReadonlySet<string>): RelatedLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const {label, to, icon} = entry as {label?: unknown; to?: unknown; icon?: unknown};
    const cleanLabel = text(label);
    const cleanTo = text(to);
    if (!cleanLabel || !cleanTo) return [];
    return [{label: cleanLabel, to: cleanTo, icon: typeof icon === 'string' && knownIcons.has(icon) ? icon : undefined}];
  });
}
