import type {ReactNode} from 'react';
import {Redirect} from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';

// The mockups have no home page; `/` must still exist because the navbar logo links to it.
export default function Home(): ReactNode {
  return <Redirect to={useBaseUrl('/docs/getting-started/introduction')} />;
}
