import React, {type ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {ICONS} from '../RelatedLinks/icons';
import {getGithubUrl} from '../../theme/Footer/githubUrl';
import {countItems, linkTarget, resolveIconName} from './rules';
import styles from './styles.module.css';

// MDX content blocks (issue 0014), registered for every MDX page in src/theme/MDXComponents.tsx.
// Every text, link and icon name comes from the page; these components hold none of their own.

const KNOWN_ICONS: ReadonlySet<string> = new Set(Object.keys(ICONS));

function Icon({name, className}: {name: unknown; className?: string}): ReactNode {
  const resolved = resolveIconName(name, KNOWN_ICONS);
  if (!resolved) return null;
  const Svg = ICONS[resolved];
  return <Svg className={className} data-icon={resolved} aria-hidden="true" focusable="false" />;
}

/** Hides a Markdown heading from sight but keeps it in the right rail and for screen readers. */
export function VisuallyHidden({children}: {children?: ReactNode}): ReactNode {
  return <div className={styles.visuallyHidden}>{children}</div>;
}

export function Callout({icon, title, children}: {icon?: string; title?: ReactNode; children?: ReactNode}): ReactNode {
  return (
    <div className={styles.callout} data-block="callout">
      <Icon name={icon} className={styles.calloutIcon} />
      <div className={styles.calloutText}>
        {title && (
          <div className={styles.calloutTitle} data-part="title">
            {title}
          </div>
        )}
        <div className={styles.calloutBody} data-part="body">
          {children}
        </div>
      </div>
    </div>
  );
}

export function CardGrid({children}: {children?: ReactNode}): ReactNode {
  return (
    <div className={styles.cardGrid} data-block="card-grid">
      {children}
    </div>
  );
}

/** With `to` the whole card is a link; without it the card is a static block (rule L3). */
export function Card({icon, title, to, children}: {icon?: string; title?: ReactNode; to?: string; children?: ReactNode}): ReactNode {
  const target = linkTarget(to);
  const content = (
    <>
      {resolveIconName(icon, KNOWN_ICONS) && (
        <div className={styles.cardIcon} data-part="icon">
          <Icon name={icon} />
        </div>
      )}
      <div className={styles.cardText}>
        <div className={styles.cardTitle} data-part="title">
          {title}
        </div>
        <div className={styles.cardDescription} data-part="description">
          {children}
        </div>
      </div>
    </>
  );
  return target ? (
    <Link to={target} className={clsx(styles.card, styles.cardLink)} data-block="card">
      {content}
    </Link>
  ) : (
    <div className={styles.card} data-block="card">
      {content}
    </div>
  );
}

/** Numbered list of <Step>s; the number is the step's position. No steps → nothing (E7). */
export function Steps({children}: {children?: ReactNode}): ReactNode {
  if (countItems(children) === 0) return null;
  const items = React.Children.toArray(children).filter((child) => React.isValidElement(child));
  return (
    <ol className={styles.steps} data-block="steps">
      {items.map((child, index) => React.cloneElement(child as React.ReactElement<{number?: number}>, {number: index + 1}))}
    </ol>
  );
}

export function Step({number, title, children}: {number?: number; title?: ReactNode; children?: ReactNode}): ReactNode {
  return (
    <li className={styles.step} data-block="step">
      <span className={styles.stepNumber} data-part="number" aria-hidden="true">
        {number}
      </span>
      <div className={styles.stepText}>
        <div className={styles.stepTitle} data-part="title">
          {title}
        </div>
        <div className={styles.stepDescription} data-part="description">
          {children}
        </div>
      </div>
    </li>
  );
}

export function ButtonRow({children}: {children?: ReactNode}): ReactNode {
  return (
    <div className={styles.buttonRow} data-block="button-row">
      {children}
    </div>
  );
}

type ButtonProps = {
  to?: string;
  variant?: 'primary' | 'secondary';
  /** Icon before the label. */
  icon?: string;
  /** Icon after the label. */
  iconAfter?: string;
  children?: ReactNode;
};

/** A link styled as a button. No `to` → nothing rendered. */
export function Button({to, variant = 'primary', icon, iconAfter, children}: ButtonProps): ReactNode {
  const target = linkTarget(to);
  if (!target) return null;
  return (
    <Link to={target} className={clsx(styles.button, variant === 'secondary' ? styles.secondary : styles.primary)} data-block="button">
      <Icon name={icon} className={styles.iconLeading} />
      <span data-part="label">{children}</span>
      <Icon name={iconAfter} className={styles.iconTrailing} />
    </Link>
  );
}

/** Secondary button to `customFields.githubUrl`; hidden when the site has no GitHub link (E5). */
export function GitHubButton({children}: {children?: ReactNode}): ReactNode {
  const {siteConfig} = useDocusaurusContext();
  const url = getGithubUrl(siteConfig.customFields);
  if (!url) return null;
  return (
    <Button to={url} variant="secondary" icon="github">
      {children}
    </Button>
  );
}
