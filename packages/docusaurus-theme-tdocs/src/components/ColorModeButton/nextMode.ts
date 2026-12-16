export type ColorMode = 'light' | 'dark';

/** The mode the light/dark button switches to: dark from light, light from dark; anything unexpected counts as light. */
export function nextMode(current: unknown): ColorMode {
  return current === 'dark' ? 'light' : 'dark';
}
