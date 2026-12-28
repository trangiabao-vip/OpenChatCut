export type StyledVideoRenderTarget = 'bao-server' | 'customer-companion';

export const STYLED_VIDEO_RENDER_TARGET_KEY = 'cc.styledVideoRenderTarget.v1';
export const DEFAULT_STYLED_VIDEO_RENDER_TARGET: StyledVideoRenderTarget = 'bao-server';
export const STYLED_VIDEO_COMPANION_ORIGIN = 'http://127.0.0.1:5199';

export interface StyledVideoCompanionStatus {
  available: boolean;
  renderer?: string;
  version?: string;
}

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

export async function probeStyledVideoCompanion(timeoutMs = 1800): Promise<StyledVideoCompanionStatus> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(STYLED_VIDEO_COMPANION_ORIGIN + '/companion/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) return { available: false };
    const body = await response.json().catch(() => null) as {
      ok?: boolean; renderer?: string; version?: string;
    } | null;
    return body?.ok === true
      ? { available: true, renderer: body.renderer, version: body.version }
      : { available: false };
  } catch {
    return { available: false };
  } finally {
    window.clearTimeout(timer);
  }
}
