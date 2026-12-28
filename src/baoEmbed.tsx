import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import editorCss from './index.css?inline';
import quickActionModalCss from './components/chat/QuickActionModal.css?inline';
import { ensureLocaleDict, getLocale, prefetchLocaleDicts } from './i18n/locale';
import { loadProjectFonts } from './fonts/googleFonts';
import { hydratePlugins } from './plugins/store';
import { initSkins } from './skins';
import { BAO_API_BASE, installBaoApiBridge } from './baoHttpBridge';

let cssNode: HTMLStyleElement | null = null;
let mediaObserver: MutationObserver | null = null;
const mounted = new Map<HTMLElement, { root: Root; restoreFetch: () => void; previousEmbeddedMode?: boolean }>();

function installApiBridge(token: string): () => void {
  return installBaoApiBridge(token);
}
function installMediaBridge(): void {
  if (mediaObserver) return;
  const rewrite = (element: Element) => {
    if (!(element instanceof HTMLMediaElement) && !(element instanceof HTMLImageElement) && !(element instanceof HTMLSourceElement)) return;
    const value = element.getAttribute('src');
    if (!value || !value.startsWith('/media/')) return;
    if (element instanceof HTMLMediaElement || element instanceof HTMLImageElement) element.crossOrigin = 'anonymous';
    element.setAttribute('src', BAO_API_BASE + value);
  };
  mediaObserver = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof Element) rewrite(record.target);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        rewrite(node);
        node.querySelectorAll('img,video,audio,source').forEach(rewrite);
      }
    }
  });
  mediaObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  document.querySelectorAll('img,video,audio,source').forEach(rewrite);
}

function installCss(): void {
  if (cssNode) return;
  const style = document.createElement('style');
  style.dataset.openchatcutEmbed = 'true';
  style.textContent = editorCss.split('url(/').join('url(/embed/') + "\n" + quickActionModalCss;
  document.head.appendChild(style);
  cssNode = style;
}

export async function mount(container: HTMLElement, token: string): Promise<() => void> {
  if (mounted.has(container)) return () => unmount(container);
  installCss();
  installMediaBridge();
  const embedWindow = window as Window & { __OPENCHATCUT_EMBEDDED__?: boolean };
  const previousEmbeddedMode = embedWindow.__OPENCHATCUT_EMBEDDED__;
  embedWindow.__OPENCHATCUT_EMBEDDED__ = true;
  initSkins();
  loadProjectFonts();
  const restoreFetch = installApiBridge(token);
  // Start the locale download alongside the app chunks: serial loading made
  // opening the embedded editor wait for both network waterfalls in turn.
  const localeReady = ensureLocaleDict(getLocale()).catch(() => undefined);
  try {
    const embeddedRoute = window.localStorage.getItem('cc.embedRoute') ?? '';
    if (embeddedRoute.startsWith('#/editor/') || window.localStorage.getItem('cc.lastProjectId')) {
      // Resume the last editor in parallel with the app shell and locale.
      void import('./Editor').catch(() => undefined);
    }
  } catch { /* Stored editor navigation is optional. */ }
  const [appModule, sessionModule] = await Promise.all([
    import('./App'),
    import('./baoStudioSession'),
    localeReady,
  ]);
  const App = appModule.default;
  sessionModule.setBaoStudioToken(token);
  void hydratePlugins().catch(() => undefined);
  const root = createRoot(container);
  root.render(<StrictMode><App /></StrictMode>);
  mounted.set(container, { root, restoreFetch, previousEmbeddedMode });
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prefetchLocaleDicts);
  return () => unmount(container);
}

export function unmount(container: HTMLElement): void {
  const entry = mounted.get(container);
  if (!entry) return;
  entry.root.unmount();
  entry.restoreFetch();
  mounted.delete(container);
  if (!mounted.size) (window as Window & { __OPENCHATCUT_EMBEDDED__?: boolean }).__OPENCHATCUT_EMBEDDED__ = entry.previousEmbeddedMode;
  if (!mounted.size && cssNode) { cssNode.remove(); cssNode = null; mediaObserver?.disconnect(); mediaObserver = null; }
}
