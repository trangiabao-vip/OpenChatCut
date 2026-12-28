export type StyledVideoRenderTarget = 'bao-server' | 'customer-companion';

export const STYLED_VIDEO_RENDER_TARGET_KEY = 'cc.styledVideoRenderTarget.v1';
export const DEFAULT_STYLED_VIDEO_RENDER_TARGET: StyledVideoRenderTarget = 'bao-server';

export function loadStyledVideoRenderTarget(): StyledVideoRenderTarget {
  if (typeof window === 'undefined') return DEFAULT_STYLED_VIDEO_RENDER_TARGET;
  try {
    const value = window.localStorage.getItem(STYLED_VIDEO_RENDER_TARGET_KEY);
    return value === 'customer-companion' || value === 'bao-server'
      ? value
      : DEFAULT_STYLED_VIDEO_RENDER_TARGET;
  } catch {
    return DEFAULT_STYLED_VIDEO_RENDER_TARGET;
  }
}

export function saveStyledVideoRenderTarget(value: StyledVideoRenderTarget): void {
  try {
    window.localStorage.setItem(STYLED_VIDEO_RENDER_TARGET_KEY, value);
  } catch {
    // Settings remain usable when storage is unavailable (private browsing, etc.).
  }
}
