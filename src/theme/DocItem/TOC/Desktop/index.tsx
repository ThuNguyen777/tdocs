import type {ReactNode} from 'react';
import TOCDesktop from '@theme-original/DocItem/TOC/Desktop';
import type TOCDesktopType from '@theme/DocItem/TOC/Desktop';
import type {WrapperProps} from '@docusaurus/types';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import {translate} from '@docusaurus/Translate';
import RelatedLinks from '../../../../components/RelatedLinks';
import styles from './styles.module.css';

type Props = WrapperProps<typeof TOCDesktopType>;

// Wraps the stock desktop TOC (Unsafe to swizzle — wrapped, never ejected; issue 0008): adds the
// "On this page" heading above it and the "Related" block from front matter below it.
// The outer track only bounds how far down the sticky rail may travel (styles.module.css).
export default function TOCDesktopWrapper(props: Props): ReactNode {
  const {frontMatter} = useDoc();
  return (
    <div className={styles.track}>
      <div className={styles.rail}>
        <div className={styles.title}>
          {translate({id: 'theme.docs.toc.title', message: 'On this page', description: 'Heading above the table of contents in the right rail'})}
        </div>
        <TOCDesktop {...props} />
        <RelatedLinks related={(frontMatter as {related?: unknown}).related} />
      </div>
    </div>
  );
}
