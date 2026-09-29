/** The avatar letter from the navbar item's `label`; anything but a non-blank string means "no avatar". */
export function getAvatarInitial(label: unknown): string | undefined {
  if (typeof label !== 'string') return undefined;
  const text = label.trim();
  return text === '' ? undefined : text;
}
