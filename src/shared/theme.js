export const THEMES = ['system', 'light', 'dark'];
export const PAGE_THEMES = ['auto', ...THEMES];
export const THEME_CACHE_KEY = 'annotator-theme';

export const normalizeTheme = (value) => (THEMES.includes(value) ? value : 'system');
export const normalizePageTheme = (value) => (PAGE_THEMES.includes(value) ? value : 'auto');

export const SITE_THEMES = ['auto', 'light', 'dark'];
export const normalizeSiteTheme = (value) => (SITE_THEMES.includes(value) ? value : null);

export function siteThemeOf(settings, site) {
  const rules = settings?.siteThemes;
  return site && rules && Object.hasOwn(rules, site) ? normalizeSiteTheme(rules[site]) : null;
}

export const pageThemeFor = (settings, site) => siteThemeOf(settings, site) ?? normalizePageTheme(settings?.pageTheme);

export function resolveTheme(setting, { systemDark = false, pageTone = 'light' } = {}) {
  if (setting === 'light' || setting === 'dark') return setting;
  if (setting === 'system') return systemDark ? 'dark' : 'light';
  return pageTone === 'dark' ? 'dark' : 'light';
}

export const prefersDark = () => !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;

export function applyTheme(setting, root = document.documentElement) {
  const normal = normalizeTheme(setting);
  root.dataset.theme = resolveTheme(normal, { systemDark: prefersDark() });
  try {
    localStorage.setItem(THEME_CACHE_KEY, normal);
  } catch { }
}

export function bootTheme(root = document.documentElement) {
  const forced = new URLSearchParams(location.search).get('theme');
  if (forced === 'light' || forced === 'dark') {
    root.dataset.theme = forced;
    return;
  }
  let cached = null;
  try {
    cached = localStorage.getItem(THEME_CACHE_KEY);
  } catch { }
  root.dataset.theme = resolveTheme(normalizeTheme(cached), { systemDark: prefersDark() });
}
