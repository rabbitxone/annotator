import { getSettings, onStoreChange } from './store.js';
import { applyTheme, normalizeTheme, THEME_CACHE_KEY } from './theme.js';

export function followTheme() {
  let setting = 'system';
  try {
    setting = normalizeTheme(localStorage.getItem(THEME_CACHE_KEY));
  } catch { }
  const apply = () => applyTheme(setting);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', apply);
  onStoreChange(({ settings }) => {
    if (!settings) return;
    setting = normalizeTheme(settings.theme);
    apply();
  });
  getSettings()
    .then((settings) => {
      setting = normalizeTheme(settings.theme);
      apply();
    })
    .catch(() => { });
}
