import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {translate} from '@docusaurus/Translate';

// First breadcrumb as the word "Docs" instead of a house icon (issue 0008). Replaces a very small Unsafe
// component; it keeps the stock markup (`breadcrumbs__item` / `breadcrumbs__link`) so Infima styles still apply.
export default function HomeBreadcrumbItem(): ReactNode {
  const homeHref = useBaseUrl('/');
  return (
    <li className="breadcrumbs__item">
      <Link className="breadcrumbs__link" href={homeHref}>
        {translate({id: 'theme.docs.breadcrumbs.docs', message: 'Docs', description: 'Text of the first breadcrumb, linking to the docs home'})}
      </Link>
    </li>
  );
}
