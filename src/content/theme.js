import { resolveTheme } from '../shared/theme.js';
import { UI_HOST_TAG } from './anchoring.js';
import { MARK_TAG } from './highlighter.js';
import { parseColor, surfaceOf, toneOf } from './tone.js';

const isOurs = (el) => el.localName === UI_HOST_TAG || el.localName === MARK_TAG;

function pageElementAt(x, y) {
  const stack = document.elementsFromPoint(x, y);
  const el = stack.find((el) => !isOurs(el)) ?? document.body ?? document.documentElement;
  return surfaceOf(el, { root: document.documentElement, body: document.body, paints: hasBackground });
}

function hasBackground(el) {
  const style = getComputedStyle(el);
  return style.backgroundImage !== 'none' || (parseColor(style.backgroundColor)?.a ?? 0) > 0;
}

export function toneAt(point = null) {
  try {
    const x = point?.x ?? window.innerWidth / 2;
    const y = point?.y ?? window.innerHeight / 2;
    const inside = (v, max) => Number.isFinite(v) && v >= 0 && v < max;
    const spot = inside(x, window.innerWidth) && inside(y, window.innerHeight) ? pageElementAt(x, y) : pageElementAt(window.innerWidth / 2, window.innerHeight / 2);
    return toneOf(spot);
  } catch {
    return 'light';
  }
}

export function themeFor(setting, point = null) {
  const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
  return resolveTheme(setting, { systemDark, pageTone: setting === 'auto' ? toneAt(point) : 'light' });
}
