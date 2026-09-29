import type {ReactNode} from 'react';
import clsx from 'clsx';
import {useColorMode} from '@docusaurus/theme-common';
import {translate} from '@docusaurus/Translate';
import SunIcon from '../../icons/sun.svg';
import {nextMode} from './nextMode';
import styles from './styles.module.css';

// Light ↔ dark switch used by the navbar and the footer (issue 0012). Both read the same colour-mode
// context, so they always agree; Docusaurus stores the choice. The pack has no moon icon, so the sun
// stays in both modes and the label says what a press will do.
export default function ColorModeButton({className}: {className?: string}): ReactNode {
  const {colorMode, setColorMode} = useColorMode();
  const target = nextMode(colorMode);
  const label =
    target === 'dark'
      ? translate({id: 'theme.colorMode.switchToDark', message: 'Switch to dark mode', description: 'Label of the sun button while the site is light'})
      : translate({id: 'theme.colorMode.switchToLight', message: 'Switch to light mode', description: 'Label of the sun button while the site is dark'});
  return (
    <button type="button" className={clsx(styles.button, className)} aria-label={label} title={label} onClick={() => setColorMode(target)}>
      <SunIcon aria-hidden="true" />
    </button>
  );
}
