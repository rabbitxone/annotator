import { api } from '../../shared/api.js';
import { h } from '../../shared/dom.js';
import { t } from '../../shared/i18n.js';
import { icon } from '../../shared/icons.js';
import { clearFavicons, setSiteRule, setSiteTheme, siteRuleOf, updateSettings } from '../../shared/store.js';
import { fileAccessKeys } from '../../shared/file-access.js';
import { normalizePageTheme, normalizeTheme, siteThemeOf } from '../../shared/theme.js';
import { shortcutNode } from '../../shared/keys.js';
import { citationOf, citationPieces, DEFAULT_TEMPLATE, TEMPLATE_MAX } from '../../shared/cite.js';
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

const SAMPLE = () => ({
  authors: ['Jan Kowalski'],
  site: 'Example Blog',
  title: t('citationSampleTitle'),
  published: '2024-03-07',
  accessed: new Date().toISOString().slice(0, 10),
  url: 'https://example.com/notes',
});

function renderCitation(style, template) {
  return citationPieces(style, { ...SAMPLE(), template }).map((p) =>
    p.url ? h('span', { class: 'citation-url' }, p.label) : p.italic ? h('em', null, p.text) : p.text,
  );
}

function citationSetting(settings, { compact, save }) {
  let { style, template } = citationOf(settings);
  const preview = h('p', { class: 'citation-preview', 'aria-live': 'polite' });
  const draw = () => preview.replaceChildren('— ', ...renderCitation(style, template));

  let timer = null;
  const saveTemplate = () => {
    clearTimeout(timer);
    save({ citationTemplate: input.value.trim() ? input.value : '' });
  };
  const input = h('input', {
    class: 'input citation-template',
    type: 'text',
    value: settings.citationTemplate || DEFAULT_TEMPLATE,
    maxlength: TEMPLATE_MAX,
    spellcheck: 'false',
    'aria-label': t('citationTemplate'),
    placeholder: DEFAULT_TEMPLATE,
    oninput: () => {
      template = input.value.trim() ? input.value : DEFAULT_TEMPLATE;
      draw();
      clearTimeout(timer);
      timer = setTimeout(saveTemplate, 400);
    },
    onchange: () => saveTemplate(),
  });
  const custom = h(
    'div',
    { class: 'citation-custom', hidden: style !== 'custom' },
    input,
    h('p', { class: 'setting-sublabel' }, t('citationTemplateHint')),
  );

  const item = settingItem(
    'copy',
    t('settingCitation'),
    compact ? null : t('settingCitationHint'),
    segmented(
      [
        { value: 'link', label: t('citationLink') },
        { value: 'apa', label: 'APA' },
        { value: 'mla', label: 'MLA' },
        { value: 'custom', label: t('citationCustom') },
      ],
      style,
      (next) => {
        style = next;
        custom.hidden = style !== 'custom';
        draw();
        save({ citationStyle: style });
      },
      { ariaLabel: t('settingCitation') },
    ),
    null,
    { stacked: compact },
  );
  item.append(h('div', { class: 'citation-extra' }, custom, preview));
  draw();
  return item;
}

export function settingsPanel(settings, { compact = false, site = null, siteName = null, siteAppLike = false, siteUnavailable = null, fileAccess = null } = {}) {
  const save = (patch) => updateSettings(patch);
  let current = settings.defaultColor;

  return h(
    'div',
    { class: 'settings-panel' },
    settingItem(
      'highlighter',
      t('settingToolbar'),
      t('settingToolbarHint'),
      toggle(settings.selectionToolbar, t('settingToolbar'), (selectionToolbar) => save({ selectionToolbar })),
    ),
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
      { stacked: compact },
    ),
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
    ),
    !compact &&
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
        (theme) => save({ theme }),
        { ariaLabel: t('settingTheme') },
      ),
    ),
    !compact &&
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
        (pageTheme) => save({ pageTheme }),
        { ariaLabel: t('settingPageTheme') },
      ),
    ),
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
        (highlightStyle) => save({ highlightStyle }),
      ),
    ),
    citationSetting(settings, { compact, save }),
    !compact &&
    settingItem(
      'globe',
      t('settingPageIcons'),
      t('settingPageIconsHint'),
      toggle(settings.pageIcons !== false, t('settingPageIcons'), (pageIcons) => {
        save({ pageIcons });
        if (!pageIcons) clearFavicons().catch((err) => console.error('Annotator: removing page icons failed', err));
      }),
    ),
    settingItem(
      'tag',
      t('settingDefaultColor'),
      compact ? null : t('settingDefaultColorHint'),
      liveSwatchPicker(
        (changed) => (current = changed?.defaultColor ?? current),
        (defaultColor) => {
          current = defaultColor;
          save({ defaultColor });
        },
      ),
    ),
  );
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
