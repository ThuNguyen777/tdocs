import type {ReactNode} from 'react';
import {getAvatarInitial} from './initial';
import styles from './styles.module.css';

type Props = {label?: unknown; mobile?: boolean};

// Avatar circle from the mockup (issue 0006). The site has no sign-in, so it is decoration:
// the letter comes from the navbar item's `label` and nothing is announced to screen readers.
export default function NavbarAvatar({label, mobile}: Props): ReactNode {
  const initial = getAvatarInitial(label);
  if (mobile || !initial) return null;
  return (
    <span className={styles.avatar} aria-hidden="true">
      {initial}
    </span>
  );
}
