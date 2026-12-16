import type {ReactNode} from 'react';
import clsx from 'clsx';
import {useColorMode} from '@docusaurus/theme-common';
import {translate} from '@docusaurus/Translate';
import MoonIcon from '../../icons/moon.svg';
import SunIcon from '../../icons/sun.svg';
import {nextMode} from './nextMode';
import styles from './styles.module.css';

// Light ↔ dark switch used by the navbar and the footer (issue 0012). Both read the same colour-mode
// context, so they always agree; Docusaurus stores the choice. The icon shows the mode that is on (sun, moon), the label
// says what a press will do. Both icons are in the HTML and CSS picks one: React learns the mode only after it has
// started, and a dark page would open with a sun.
export default function ColorModeButton({className}: {className?: string}): ReactNode {
  const {colorMode, setColorMode} = useColorMode();
  const target = nextMode(colorMode);
  const label =
    target === 'dark'
      ? translate({id: 'theme.colorMode.switchToDark', message: 'Switch to dark mode', description: 'Label of the light/dark button while the site is light'})
      : translate({id: 'theme.colorMode.switchToLight', message: 'Switch to light mode', description: 'Label of the light/dark button while the site is dark'});
  return (
    <button type="button" className={clsx(styles.button, className)} aria-label={label} title={label} onClick={() => setColorMode(target)}>
      <MoonIcon className={styles.moon} aria-hidden="true" />
      <SunIcon className={styles.sun} aria-hidden="true" />
    </button>
  );
}
