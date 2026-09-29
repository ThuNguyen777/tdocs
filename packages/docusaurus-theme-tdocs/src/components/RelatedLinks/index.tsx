import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import {translate} from '@docusaurus/Translate';
import {ICONS} from './icons';
import {toRelatedLinks} from './related';
import styles from './styles.module.css';

const KNOWN_ICONS: ReadonlySet<string> = new Set(Object.keys(ICONS));

// "Related" block of the right rail (issue 0008). Data comes from the page's front matter:
// `related: [{label, to, icon}]`, `icon` being a file name in src/icons/. No usable entry → nothing rendered.
export default function RelatedLinks({related}: {related: unknown}): ReactNode {
  const links = toRelatedLinks(related, KNOWN_ICONS);
  if (links.length === 0) return null;
  return (
    <div className={styles.related}>
      <hr className={styles.divider} />
      <div className={styles.title}>
        {translate({id: 'theme.docs.related.title', message: 'Related', description: 'Heading of the related links in the right rail'})}
      </div>
      <ul className={styles.list}>
        {links.map(({label, to, icon}) => {
          const Icon = icon ? ICONS[icon] : undefined;
          return (
            <li key={`${to}|${label}`} className={styles.item}>
              <Link className={styles.link} to={to} data-related-link="">
                {Icon && <Icon className={styles.icon} data-icon={icon} aria-hidden="true" />}
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
