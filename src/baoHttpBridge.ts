export const BAO_API_ORIGIN = 'https://taovideoai-api.bao-trangia012.workers.dev';
export const BAO_API_BASE = BAO_API_ORIGIN + '/api/bao-edit';
export const BAO_API_PATHS = [
  '/api/',
  '/llm',
  '/e2b',
  '/generate',
  '/render',
  '/export',
  '/upload',
  '/media',
  '/assemblyai',
  '/agent-runs',
  '/jobs',
  '/skills',
] as const;

type TokenSource = string | (() => string);

type BridgeOptions = {
  apiOrigin?: string;
  apiPaths?: readonly string[];
};

type XhrBridgeState = {
  token: string;
  tenantRequest: boolean;
  headersApplied: boolean;
};

const XHR_BRIDGE_STATE = Symbol.for('bao-studio.api-bridge.xhr-state');

function xhrState(xhr: XMLHttpRequest): XhrBridgeState | undefined {
  return (xhr as XMLHttpRequest & { [XHR_BRIDGE_STATE]?: XhrBridgeState })[XHR_BRIDGE_STATE];
}

function setXhrState(xhr: XMLHttpRequest, state: XhrBridgeState): void {
  (xhr as XMLHttpRequest & { [XHR_BRIDGE_STATE]?: XhrBridgeState })[XHR_BRIDGE_STATE] = state;
}

function clearXhrState(xhr: XMLHttpRequest): void {
  delete (xhr as XMLHttpRequest & { [XHR_BRIDGE_STATE]?: XhrBridgeState })[XHR_BRIDGE_STATE];
}

export function rewriteBaoApiUrl(
  input: string | URL,
  origin: string,
  apiOrigin = BAO_API_ORIGIN,
  apiPaths: readonly string[] = BAO_API_PATHS,
): URL | null {
  let sourceUrl: URL;
  try {
    sourceUrl = new URL(String(input), origin);
  } catch {
    return null;
  }
  if (sourceUrl.origin !== origin || !apiPaths.some((prefix) => sourceUrl.pathname.startsWith(prefix))) return null;
  const target = new URL(apiOrigin);
  sourceUrl.protocol = target.protocol;
  sourceUrl.host = target.host;
  sourceUrl.pathname = '/api/bao-edit' + sourceUrl.pathname;
  return sourceUrl;
}

/**
 * Media elements do not send the Authorization header that the fetch/XHR
 * bridge adds. The Worker therefore accepts the same tenant token in the
 * query string for media requests. Keep this rewrite limited to the
 * project-owned media path so ordinary shell and CDN URLs are untouched.
 */
export function rewriteBaoMediaUrl(
  input: string | URL,
  origin: string,
  token: string,
  apiOrigin = BAO_API_ORIGIN,
): URL | null {
  if (!token) return null;
  const rewritten = rewriteBaoApiUrl(input, origin, apiOrigin, ['/media/']);
  if (!rewritten) return null;
  rewritten.searchParams.set('token', token);
  return rewritten;
}

/**
 * Routes both fetch and XMLHttpRequest API calls from the embedded editor to
 * the tenant Worker. Upload fallback uses XHR, so patching fetch alone leaves
 * the file bytes on the Bao Studio Firebase shell origin.
 */
function bearerToken(token: TokenSource): string {
  return typeof token === 'function' ? token() : token;
}

export function installBaoApiBridge(token: TokenSource, options: BridgeOptions = {}): () => void {
  if (typeof window === 'undefined' || typeof XMLHttpRequest === 'undefined') return () => {};
  const apiOrigin = options.apiOrigin ?? BAO_API_ORIGIN;
  const apiPaths = options.apiPaths ?? BAO_API_PATHS;
  const origin = window.location.origin;
  const originalFetch = window.fetch.bind(window);
  const originalOpen = XMLHttpRequest.prototype.open as unknown as (this: XMLHttpRequest, method: string, url: string | URL, async?: boolean, username?: string | null, password?: string | null) => void;
  const originalSend = XMLHttpRequest.prototype.send as unknown as (this: XMLHttpRequest, body?: XMLHttpRequestBodyInit | null) => void;
  const restoreMediaPatches: Array<() => void> = [];

  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const request = input instanceof Request ? input : undefined;
      const source = new URL(request ? request.url : String(input), window.location.href);
      const rewritten = rewriteBaoApiUrl(source, origin, apiOrigin, apiPaths);
      if (!rewritten) return originalFetch(input, init);
      const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
      const headers = new Headers(request?.headers);
      new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
      const bearer = bearerToken(token);
      if (bearer) headers.set('Authorization', `Bearer ${bearer}`);
      if (method !== 'GET' && method !== 'HEAD') headers.set('x-bao-tenant-request', '1');
      const target = request ? new Request(rewritten, request) : rewritten;
      return originalFetch(target, { ...init, headers, credentials: 'omit' });
    } catch {
      return originalFetch(input, init);
    }
  }) as typeof window.fetch;

  XMLHttpRequest.prototype.open = function(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async: boolean = true,
    username?: string | null,
    password?: string | null,
  ): void {
    const source = new URL(String(url), window.location.href);
    const rewritten = rewriteBaoApiUrl(source, origin, apiOrigin, apiPaths);
    if (!rewritten) {
      clearXhrState(this);
      originalOpen.call(this, method, url, async, username, password);
      return;
    }
    originalOpen.call(this, method, rewritten, async, username, password);
    const bearer = bearerToken(token);
    setXhrState(this, { token: bearer, tenantRequest: !['GET', 'HEAD'].includes(method.toUpperCase()), headersApplied: false });
  };

  XMLHttpRequest.prototype.send = function(this: XMLHttpRequest, body?: XMLHttpRequestBodyInit | null): void {
    const state = xhrState(this);
    if (state && !state.headersApplied) {
      if (state.token) this.setRequestHeader('Authorization', `Bearer ${state.token}`);
      if (state.tenantRequest) this.setRequestHeader('x-bao-tenant-request', '1');
      state.headersApplied = true;
    }
    originalSend.call(this, body as XMLHttpRequestBodyInit | null);
  };

  const rewriteMediaValue = (value: string): string => {
    const rewritten = rewriteBaoMediaUrl(value, origin, bearerToken(token), apiOrigin);
    return rewritten?.toString() ?? value;
  };

  const patchSrcProperty = (constructor: typeof HTMLMediaElement | typeof HTMLImageElement | typeof HTMLSourceElement | undefined): void => {
    if (!constructor) return;
    const descriptor = Object.getOwnPropertyDescriptor(constructor.prototype, 'src');
    if (!descriptor?.set) return;
    Object.defineProperty(constructor.prototype, 'src', {
      ...descriptor,
      set(this: unknown, value: string) {
        descriptor.set!.call(this, rewriteMediaValue(value));
      },
    });
    restoreMediaPatches.push(() => Object.defineProperty(constructor.prototype, 'src', descriptor));
  };

  patchSrcProperty(window.HTMLMediaElement);
  patchSrcProperty(window.HTMLImageElement);
  patchSrcProperty(window.HTMLSourceElement);

  if (typeof Element !== 'undefined') {
    const originalSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name: string, value: string): void {
      originalSetAttribute.call(this, name, name.toLowerCase() === 'src' ? rewriteMediaValue(value) : value);
    };
    restoreMediaPatches.push(() => { Element.prototype.setAttribute = originalSetAttribute; });
  }

  return () => {
    window.fetch = originalFetch;
    XMLHttpRequest.prototype.open = originalOpen;
    XMLHttpRequest.prototype.send = originalSend;
    for (const restore of restoreMediaPatches.reverse()) restore();
  };
}
