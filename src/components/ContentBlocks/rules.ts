import React, {type ReactNode} from 'react';

/**
 * Icon name given to a content block. Absent or blank → no icon. Anything else must be a file name in
 * src/icons/: a typo throws during the build (issue 0014, E2) instead of shipping an empty tile.
 */
export function resolveIconName(value: unknown, knownIcons: ReadonlySet<string>): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') {
    const name = value.trim();
    if (name === '') return undefined;
    if (knownIcons.has(name)) return name;
  }
  throw new Error(`Unknown icon "${String(value)}": use a file name from src/icons/`);
}

/** Link target of a card or button. Anything but a non-blank string means "no link" (E1). */
export function linkTarget(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const target = value.trim();
  return target === '' ? undefined : target;
}

/** Number of element children; the whitespace MDX leaves between tags does not count (E7). */
export function countItems(children: ReactNode): number {
  return React.Children.toArray(children).filter((child) => React.isValidElement(child)).length;
}
