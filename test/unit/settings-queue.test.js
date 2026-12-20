import assert from 'node:assert/strict';
import { test } from 'node:test';

const data = {};
const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), Math.random() * 5));
globalThis.chrome = {
  storage: {
    local: {
      get: (key) => later({ [key]: structuredClone(data[key]) }),
      set: (items) => later(Object.assign(data, structuredClone(items))),
    },
  },
};
const { getSettings, setSiteRule, updateSettings } = await import('../../src/shared/store.js');

test('quick settings changes in a row all stay saved', async () => {
  await Promise.all([
    updateSettings({ citationTemplate: '{title}' }),
    updateSettings({ citationDate: 'long' }),
    setSiteRule('a.com', 'never'),
    updateSettings((current) => ({ citationItalic: !current.citationItalic })),
  ]);
  const settings = await getSettings();
  assert.equal(settings.citationTemplate, '{title}');
  assert.equal(settings.citationDate, 'long');
  assert.equal(settings.citationItalic, false);
  assert.deepEqual(settings.siteRules, { 'a.com': 'never' });
});

test('a failed change does not block the next one', async () => {
  await assert.rejects(updateSettings(() => { throw new Error('boom'); }));
  assert.equal((await updateSettings({ quickKeys: true })).quickKeys, true);
});
