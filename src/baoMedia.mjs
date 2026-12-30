// Native media elements cannot attach bearer headers. Keep credentials out
// of the DOM and release each object URL when its element leaves the editor.
export function installBaoMedia(base, token) {
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, input, ...args) {
    const url = new URL(input, location.href);
    if (url.origin !== location.origin || url.pathname !== '/upload' || method.toUpperCase() !== 'POST')
      return open.call(this, method, input, ...args);
    open.call(this, method, base + url.pathname + url.search, ...args);
    this.setRequestHeader('Authorization', 'Bearer ' + token);
    this.setRequestHeader('x-bao-tenant-request', '1');
  };
  const active = new Map();
  const release = el => {
    const state = active.get(el);
    if (!state) return;
    active.delete(el);
    state.controller.abort();
    if (state.blob) URL.revokeObjectURL(state.blob);
  };
  const selector = 'img,video,audio,source';
  const update = async el => {
    const src = el.getAttribute('src');
    const old = active.get(el);
    if (old && (old.src === src || old.display === src)) return;
    release(el);
    if (!src?.startsWith('/media/uploads/')) return;
    const url = new URL(src, location.href);
    if (!url.pathname.startsWith('/media/uploads/')) return;
    // React starts playback on hover before the authenticated bytes arrive.
    // Assigning a new src cancels that pending play request.
    const preview = el instanceof HTMLVideoElement && el.muted && el.loop
      && el.closest('.cc-asset-thumb');
    const state = {src, controller: new AbortController()};
    active.set(el, state);
    try {
      const response = await fetch(base + url.pathname + url.search, {
        headers: {Authorization: 'Bearer ' + token}, credentials: 'omit',
        signal: state.controller.signal, redirect: 'error'
      });
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      if (active.get(el) !== state || el.getAttribute('src') !== src) return;
      state.blob = URL.createObjectURL(blob);
      state.display = state.blob + url.hash;
      el.src = state.display;
      if (preview && el.isConnected) void el.play().catch(error => {
        if (error.name !== 'AbortError') console.warn('Media preview failed', error.name);
      });
      if (el.tagName === 'SOURCE') el.parentElement?.load?.();
    } catch (error) {
      if (!state.controller.signal.aborted) {
        release(el);
        console.error('Bao media load failed', error.message);
      }
    }
  };
  const scan = el => {
    if (!(el instanceof Element) || !el.isConnected) return;
    if (el.matches(selector)) void update(el);
    el.querySelectorAll(selector).forEach(update);
  };
  const observer = new MutationObserver(records => {
    for (const el of active.keys()) if (!el.isConnected) release(el);
    for (const record of records) {
      if (record.type === 'attributes') scan(record.target);
      record.addedNodes.forEach(scan);
    }
  });
  observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['src']});
  scan(document.body);
  return {disconnect() {
    observer.disconnect();
    for (const el of active.keys()) release(el);
    XMLHttpRequest.prototype.open = open;
  }};
}
