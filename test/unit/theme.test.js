import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePageTheme, normalizeSiteTheme, normalizeTheme, pageThemeFor, resolveTheme } from '../../src/shared/theme.js';

test('an explicit choice wins over the system and the page', () => {
  assert.equal(resolveTheme('dark', { systemDark: false, pageTone: 'light' }), 'dark');
  assert.equal(resolveTheme('light', { systemDark: true, pageTone: 'dark' }), 'light');
});

test('system follows the system and ignores the page', () => {
  assert.equal(resolveTheme('system', { systemDark: true, pageTone: 'light' }), 'dark');
  assert.equal(resolveTheme('system', { systemDark: false, pageTone: 'dark' }), 'light');
});

test('auto follows the page and ignores the system', () => {
  assert.equal(resolveTheme('auto', { systemDark: false, pageTone: 'dark' }), 'dark');
  assert.equal(resolveTheme('auto', { systemDark: true, pageTone: 'light' }), 'light');
  assert.equal(resolveTheme('bogus', { pageTone: 'dark' }), 'dark');
  assert.equal(resolveTheme(undefined), 'light');
});

test('stored values that are not themes fall back to the defaults', () => {
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme('auto'), 'system', 'the pages have no auto');
  assert.equal(normalizeTheme(5), 'system');
  assert.equal(normalizePageTheme('auto'), 'auto');
  assert.equal(normalizePageTheme('system'), 'system');
  assert.equal(normalizePageTheme('neon'), 'auto');
});

test('a site theme overrides the global one for that site only', () => {
  const settings = { pageTheme: 'dark', siteThemes: { 'a.com': 'light', 'b.com': 'auto', 'c.com': 'neon' } };
  assert.equal(pageThemeFor(settings, 'a.com'), 'light');
  assert.equal(pageThemeFor(settings, 'b.com'), 'auto');
  assert.equal(pageThemeFor(settings, 'c.com'), 'dark', 'an unknown value falls back to the global one');
  assert.equal(pageThemeFor(settings, 'other.com'), 'dark');
  assert.equal(pageThemeFor(settings, null), 'dark');
  assert.equal(pageThemeFor({}, 'a.com'), 'auto');
});

test('site themes ignore inherited keys', () => {
  assert.equal(pageThemeFor({ pageTheme: 'light', siteThemes: {} }, 'constructor'), 'light');
  assert.equal(pageThemeFor({ pageTheme: 'light', siteThemes: {} }, '__proto__'), 'light');
  assert.equal(normalizeSiteTheme('system'), null, 'a site is either left on the default or set to auto, light or dark');
});
