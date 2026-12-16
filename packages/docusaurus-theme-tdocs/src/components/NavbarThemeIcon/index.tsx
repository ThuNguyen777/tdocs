import type {ReactNode} from 'react';
import ColorModeButton from '../ColorModeButton';
import styles from './styles.module.css';

// The light/dark switch in the navbar (issue 0012), on the pale disc measured on the mockup (issue 0006), on every screen
// size. `mobile` is the copy Docusaurus draws inside the open menu: one button in the bar is enough.
export default function NavbarThemeIcon({mobile}: {mobile?: boolean}): ReactNode {
  if (mobile) return null;
  return <ColorModeButton className={styles.themeIcon} />;
}
