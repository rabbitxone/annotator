import { api } from '../../shared/api.js';
import { h } from '../../shared/dom.js';
import { t } from '../../shared/i18n.js';
import { icon } from '../../shared/icons.js';
import { clearFavicons, setSiteRule, setSiteTheme, siteRuleOf, updateSettings } from '../../shared/store.js';
import { fileAccessKeys } from '../../shared/file-access.js';
import { normalizePageTheme, normalizeTheme, siteThemeOf } from '../../shared/theme.js';
import { shortcutNode } from '../../shared/keys.js';
import { citationSetting } from './citation-setting.js';
import { segmented } from './segmented.js';
import { liveSwatchPicker } from './swatch-picker.js';
import { categoryEditor } from './category-editor.js';
import { fileAccessButton } from './file-access.js';
import { notice } from './notice.js';
import { toggle } from './toggle.js';

function settingItem(iconName, label, sublabel, trailing, callout, { stacked = false } = {}) {
  return h(
    'div',
    { class: ['setting-item', stacked && 'setting-stacked'] },
    h(
      'div',
      { class: 'setting-info' },
      h('span', { class: 'setting-icon' }, icon(iconName)),
      h(
        'div',
        null,
        h('p', { class: 'setting-label' }, label),
        sublabel && h('p', { class: 'setting-sublabel' }, sublabel),
      ),
    ),
    trailing,
    callout &&
    h('p', { class: 'setting-callout' }, icon('info', { size: 12 }), h('span', null, callout)),
  );
}

const panel = (...items) => h('div', { class: 'settings-panel' }, ...items);

const toolbarItem = (settings) =>
  settingItem(
    'highlighter',
    t('settingToolbar'),
    t('settingToolbarHint'),
    toggle(settings.selectionToolbar, t('settingToolbar'), (selectionToolbar) => updateSettings({ selectionToolbar })),
  );

const fileAccessItem = (fileAccess) =>
  fileAccess !== null &&
  settingItem(
    'folder',
    t('settingFileAccess'),
    fileAccess ? t('settingFileAccessOn') : t(fileAccessKeys.off),
    fileAccess
      ? h('span', { class: 'badge badge-accent' }, icon('tick', { size: 12 }), t('settingFileAccessAllowed'))
      : fileAccessButton(),
    null,
    { stacked: !fileAccess },
  );

const styleItem = (settings) =>
  settingItem(
    'underline',
    t('settingStyle'),
    null,
    segmented(
      [
        { value: 'background', label: t('styleBackground') },
        { value: 'underline', label: t('styleUnderline') },
      ],
      settings.highlightStyle,
      (highlightStyle) => updateSettings({ highlightStyle }),
    ),
  );

function defaultColorItem(settings, hint) {
  let current = settings.defaultColor;
  return settingItem(
    'tag',
    t('settingDefaultColor'),
    hint,
    liveSwatchPicker(
      (changed) => (current = changed?.defaultColor ?? current),
      (defaultColor) => {
        current = defaultColor;
        updateSettings({ defaultColor });
      },
    ),
  );
}

export function popupSettingsPanel(settings, { site = null, siteName = null, siteAppLike = false, siteUnavailable = null, fileAccess = null } = {}) {
  return panel(
    toolbarItem(settings),
    site &&
    settingItem(
      'globe',
      t('settingSiteDisable'),
      siteName ?? site,
      siteUnavailable
        ? toggle(false, t('settingSite'), () => { }, { disabled: true })
        : siteAppLike
          ? toggle(siteRuleOf(settings, site) !== 'always', t('settingSite'), (on) => setSiteRule(site, on ? 'auto' : 'always'))
          : toggle(siteRuleOf(settings, site) === 'never', t('settingSite'), (on) => setSiteRule(site, on ? 'never' : 'auto')),
      siteUnavailable ?? (siteAppLike ? t('settingSiteAppHint') : null),
    ),
    site &&
    !siteUnavailable &&
    settingItem(
      'sun',
      t('settingSiteTheme'),
      t('settingSiteThemeHint'),
      segmented(
        [
          { value: 'default', label: t('siteThemeDefault') },
          { value: 'auto', label: t('pageThemeAuto') },
          { value: 'light', label: t('themeLight') },
          { value: 'dark', label: t('themeDark') },
        ],
        siteThemeOf(settings, site) ?? 'default',
        (theme) => setSiteTheme(site, theme),
        { ariaLabel: t('settingSiteTheme') },
      ),
      null,
      { stacked: true },
    ),
    fileAccessItem(fileAccess),
    styleItem(settings),
    defaultColorItem(settings, null),
  );
}

export function appearancePanel(settings) {
  return panel(
    settingItem(
      'moon',
      t('settingTheme'),
      t('settingThemeHint'),
      segmented(
        [
          { value: 'system', label: t('themeSystem') },
          { value: 'light', label: t('themeLight') },
          { value: 'dark', label: t('themeDark') },
        ],
        normalizeTheme(settings.theme),
        (theme) => updateSettings({ theme }),
        { ariaLabel: t('settingTheme') },
      ),
    ),
    settingItem(
      'sun',
      t('settingPageTheme'),
      t('settingPageThemeHint'),
      segmented(
        [
          { value: 'auto', label: t('pageThemeAuto') },
          { value: 'system', label: t('themeSystem') },
          { value: 'light', label: t('themeLight') },
          { value: 'dark', label: t('themeDark') },
        ],
        normalizePageTheme(settings.pageTheme),
        (pageTheme) => updateSettings({ pageTheme }),
        { ariaLabel: t('settingPageTheme') },
      ),
    ),
    settingItem(
      'globe',
      t('settingPageIcons'),
      t('settingPageIconsHint'),
      toggle(settings.pageIcons !== false, t('settingPageIcons'), (pageIcons) => {
        updateSettings({ pageIcons });
        if (!pageIcons) clearFavicons().catch((err) => console.error('Annotator: removing page icons failed', err));
      }),
    ),
  );
}

export function highlightingPanel(settings, { fileAccess = null } = {}) {
  return panel(
    toolbarItem(settings),
    styleItem(settings),
    defaultColorItem(settings, t('settingDefaultColorHint')),
    fileAccessItem(fileAccess),
  );
}

export function citationPanel(settings) {
  return panel(citationSetting(settings, { save: (patch) => updateSettings(patch), settingItem }));
}

const COMMANDS = ['highlight', 'highlight-note', 'toggle-panel'];

export function openShortcutSettings() {
  if (api.commands?.openShortcutSettings) api.commands.openShortcutSettings();
  else api.tabs.create({ url: 'chrome://extensions/shortcuts' });
}

export function shortcutsPanel() {
  const rows = h('div');
  const panel = h(
    'div',
    { class: 'settings-panel' },
    rows,
    settingItem(
      'highlighter',
      t('shortcutToolbarKeys'),
      t('shortcutToolbarKeysHint'),
      h('span', { class: 'kbd-group' }, h('kbd', { class: 'kbd' }, '1–9'), h('kbd', { class: 'kbd' }, '/'), h('kbd', { class: 'kbd' }, 'N')),
    ),
    h(
      'div',
      { class: 'setting-item setting-actions' },
      h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: openShortcutSettings }, icon('keyboard', { size: 14 }), t('shortcutChange')),
    ),
  );

  Promise.resolve(api.commands?.getAll?.())
    .then((commands = []) => {
      const known = new Map(commands.map((c) => [c.name, c.shortcut]));
      rows.replaceWith(
        ...COMMANDS.map((name) => {
          const shortcut = known.get(name);
          return settingItem(
            name === 'toggle-panel' ? 'panel' : name === 'highlight' ? 'highlighter' : 'noteEdit',
            t(`cmd_${name.replace(/-/g, '_')}`),
            null,
            shortcut ? shortcutNode(shortcut, { className: 'kbd', size: 13 }) : h('kbd', { class: 'kbd kbd-empty' }, t('shortcutNone')),
          );
        }),
      );
    })
    .catch(() => { });
  return panel;
}

export function dataPanel({ onExport, onImport, onRelocate }) {
  const file = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: () => {
      if (file.files[0]) onImport(file.files[0]);
      file.value = '';
    },
  });
  return h(
    'div',
    { class: 'settings-panel' },
    settingItem(
      'download',
      t('dataBackup'),
      t('dataBackupHint'),
      h(
        'div',
        { class: 'setting-buttons' },
        h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: onExport }, icon('download', { size: 14 }), t('actionExport')),
        h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: () => file.click() }, icon('upload', { size: 14 }), t('dataImport')),
        file,
      ),
    ),
    settingItem(
      'folder',
      t('dataRelocate'),
      t('dataRelocateHint'),
      h('button', { class: 'btn btn-outline btn-sm', type: 'button', onclick: onRelocate }, t('dataRelocateAction')),
    ),
  );
}

export function categoriesPanel(settings, { counts, onChange, onDelete }) {
  return h(
    'div',
    { class: 'settings-panel' },
    h('p', { class: 'category-intro' }, t('categoriesIntro')),
    categoryEditor({ counts, onChange, onDelete }),
    settingItem(
      'keyboard',
      t('settingQuickKeys'),
      t('settingQuickKeysHint'),
      toggle(settings.quickKeys, t('settingQuickKeys'), (quickKeys) => updateSettings({ quickKeys })),
    ),
  );
}

export function privacyNote() {
  return notice({ tone: 'accent', title: t('privacyTitle'), text: t('privacyText'), className: 'privacy-note' });
}
