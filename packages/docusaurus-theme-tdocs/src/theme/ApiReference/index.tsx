// Route component of the Scalar wrapper plugin (issue 0015), reached as `@theme/ApiReference` so no file path lands in
// the public bundle and a project can swizzle it. Replaces @scalar/docusaurus' own component, which only works when its
// script was already injected into every page; this one loads the script when the API page opens.
import React, {useEffect, useRef, useState, type ReactNode} from 'react';
import Layout from '@theme/Layout';
import {translate} from '@docusaurus/Translate';
// Maps Scalar's variables onto Infima's, so Scalar follows the site palette and colour mode.
import '@scalar/docusaurus/dist/theme.css';
import {parseConfiguration} from '../../plugins/scalar-api-reference/configuration.ts';
import {whenSettled} from './settled.ts';
import styles from './styles.module.css';

type ScalarApp = {destroy?: () => void};
type ScalarGlobal = {createApiReference: (element: HTMLElement, configuration: unknown) => ScalarApp};
type Props = {route: {configuration: string; scalarScript: string; pageTitle?: string; pageDescription?: string}};

const SCRIPT_MARK = 'data-scalar-api-reference';

/** One <script> per page load, shared by every visit to the API page; resolves once `window.Scalar` exists. */
function loadScalar(src: string): Promise<ScalarGlobal> {
  const ready = () => (window as unknown as {Scalar?: ScalarGlobal}).Scalar;
  const existing = ready();
  if (existing) return Promise.resolve(existing);

  let script = document.querySelector<HTMLScriptElement>(`script[${SCRIPT_MARK}]`);
  if (script?.dataset.failed) {
    script.remove(); // a previous attempt failed: try again on this visit
    script = null;
  }
  if (!script) {
    script = document.createElement('script');
    script.src = src;
    script.setAttribute(SCRIPT_MARK, '');
    document.head.appendChild(script);
  }
  const element = script;
  return new Promise((resolve, reject) => {
    /** The mark makes the next visit fetch the script again: a script that is done fires neither event a second time. */
    const fail = (reason: string) => {
      element.dataset.failed = 'true';
      reject(new Error(reason));
    };
    // An empty or cut-off file still fires `load`.
    element.addEventListener('load', () => (ready() ? resolve(ready()!) : fail(`${src} left no window.Scalar`)), {once: true});
    element.addEventListener('error', () => fail(`could not load ${src}`), {once: true});
  });
}

export default function ApiReference({route}: Props): ReactNode {
  const container = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    let app: ScalarApp | undefined;
    let stopWaiting: (() => void) | undefined;
    loadScalar(route.scalarScript).then(
      (Scalar) => {
        if (cancelled || !container.current) return;
        const element = container.current;
        try {
          // JSON unless the site config passes function options; only then is the text evaluated (configuration.ts).
          app = Scalar.createApiReference(element, parseConfiguration(route.configuration, {Scalar, element}));
          stopWaiting = whenSettled(element, () => setState('ready'));
        } catch (error) {
          // A configuration Scalar cannot use — or function options under a policy without 'unsafe-eval' — gets the
          // same message as a failed script load instead of a blank page; the reason stays in the console.
          console.error(error);
          setState('failed');
        }
      },
      () => !cancelled && setState('failed'),
    );
    return () => {
      cancelled = true;
      stopWaiting?.();
      app?.destroy?.();
    };
  }, [route.configuration, route.scalarScript]);

  return (
    <Layout title={route.pageTitle} description={route.pageDescription}>
      {state === 'failed' ? (
        <p role="alert">
          {translate({id: 'theme.scalarApiReference.loadFailed', message: 'The API reference could not be loaded.'})}
        </p>
      ) : (
        <div className={styles.page}>
          {state === 'loading' && (
            <p role="status" className={styles.loading}>
              {translate({id: 'theme.scalarApiReference.loading', message: 'Loading the API reference…'})}
            </p>
          )}
          {/* The class sits on a wrapper: the inner element belongs to Scalar, which may set classes of its own on it. */}
          <div className={state === 'loading' ? styles.drawing : undefined}>
            <div ref={container} />
          </div>
        </div>
      )}
    </Layout>
  );
}
