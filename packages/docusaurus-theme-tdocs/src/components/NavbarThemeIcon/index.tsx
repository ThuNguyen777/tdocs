import type {ReactNode} from 'react';
import ColorModeButton from '../ColorModeButton';
import styles from './styles.module.css';

// Navbar sun: the light/dark switch (issue 0012), on the pale disc measured on the mockup (issue 0006).
// Hidden on mobile, where the footer sun switches instead.
export default function NavbarThemeIcon({mobile}: {mobile?: boolean}): ReactNode {
  if (mobile) return null;
  return <ColorModeButton className={styles.themeIcon} />;
}
