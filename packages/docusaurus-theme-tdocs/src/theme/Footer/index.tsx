import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {usePluginData} from '@docusaurus/useGlobalData';
import {translate} from '@docusaurus/Translate';
import {useThemeConfig} from '@docusaurus/theme-common';
import type {FooterLinkItem} from '@docusaurus/theme-common';
import GithubIcon from '../../icons/github.svg';
import ColorModeButton from '../../components/ColorModeButton';
import {getGithubUrl} from './githubUrl';
import styles from './styles.module.css';

// One-row footer (issue 0005). Every string comes from config: `title`, `tagline`,
// `themeConfig.footer.links` (flat list), the theme's `githubUrl` option; the logo is the navbar logo.
export default function Footer(): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  const {footer, navbar} = useThemeConfig();
  const logoSrc = useBaseUrl(navbar.logo?.src ?? '');
  const githubUrl = getGithubUrl(usePluginData('docusaurus-theme-tdocs'));
  // Column-style footers (items grouped under titles) are not part of this design.
  const links = (footer?.links ?? []).filter((item): item is FooterLinkItem => !('items' in item) && !!item.label);

  return (
    <footer className={clsx('footer', styles.footer)}>
      <div className={styles.brand}>
        {navbar.logo?.src && <img className={styles.logo} src={logoSrc} alt="" />}
        <div className={styles.brandText}>
          <span className={styles.name}>{siteConfig.title}</span>
          {siteConfig.tagline && <span className={styles.tagline}>{siteConfig.tagline}</span>}
        </div>
      </div>

      <div className={styles.end}>
        {links.length > 0 && (
          <nav
            className={styles.links}
            aria-label={translate({id: 'theme.footer.navAriaLabel', message: 'Footer', description: 'ARIA label of the footer link list'})}>
            {links.map((item) => (
              <Link key={item.label} className={clsx('footer__link-item', styles.link)} to={item.to} href={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>
        )}
        {githubUrl && (
          <Link
            className={clsx(styles.icon, styles.github)}
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={translate({id: 'theme.footer.github', message: 'GitHub', description: 'ARIA label of the footer GitHub link'})}>
            <GithubIcon aria-hidden="true" />
          </Link>
        )}
        {/* Light/dark switch (issue 0012), same component as in the navbar. */}
        <ColorModeButton className={clsx(styles.icon, styles.colorMode)} />
      </div>
    </footer>
  );
}
