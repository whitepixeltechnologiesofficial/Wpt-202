/** Web preview only: which phone the preview pretends to be. */
const KEY = 'wpt202a-preview-platform';

export function previewPlatform(): 'android' | 'iphone' {
  try {
    return localStorage.getItem(KEY) === 'iphone' ? 'iphone' : 'android';
  } catch {
    return 'android';
  }
}

export function setPreviewPlatform(platform: 'android' | 'iphone'): void {
  try {
    localStorage.setItem(KEY, platform);
  } catch {
    // private browsing: the choice lasts until the page is closed
  }
}
