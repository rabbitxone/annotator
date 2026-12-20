import { api } from '../../shared/api.js';
import {
  AUTHOR_FORMATS,
  citationOf,
  citationPieces,
  DATE_FORMATS,
  DEFAULT_TEMPLATE,
  formatDate,
  TEMPLATE_FIELDS,
  TEMPLATE_MAX,
  unbalancedBrackets,
  unknownFields,
} from '../../shared/cite.js';
import { h } from '../../shared/dom.js';
import { t, uiLanguage } from '../../shared/i18n.js';
import { icon } from '../../shared/icons.js';
import { segmented } from './segmented.js';
import { toggle } from './toggle.js';

const SAMPLE_DATE = '2024-03-07';
const SAMPLE_AUTHOR = 'Jan Kowalski';
const AUTHOR_EXAMPLES = { full: 'Jan Kowalski', 'last-first': 'Kowalski, Jan', 'last-initials': 'Kowalski, J.' };

const sample = (full) => ({
  authors: full ? [SAMPLE_AUTHOR] : [],
  site: 'Example Blog',
  title: t('citationSampleTitle'),
  published: full ? SAMPLE_DATE : '',
  accessed: new Date().toISOString().slice(0, 10),
  url: 'https://example.com/notes',
});

function renderPieces(pieces) {
  return pieces.map((p) => (p.url ? h('span', { class: 'citation-url' }, p.label) : p.italic ? h('em', null, p.text) : p.text));
}

function field(label, control) {
  return h('div', { class: 'citation-field' }, h('span', { class: 'citation-field-label' }, label), control);
}

export function citationSetting(settings, { compact, save, settingItem }) {
  const locale = uiLanguage();
  const config = citationOf(settings, locale);
  let templateText = settings.citationTemplate || DEFAULT_TEMPLATE;

  const previewFull = h('p', { class: 'citation-preview-text', 'aria-live': 'polite' });
  const previewBare = h('p', { class: 'citation-preview-text' });
  const bare = h(
    'div',
    { class: 'citation-preview-row' },
    h('span', { class: 'citation-preview-label' }, t('citationPreviewBare')),
    previewBare,
  );
  const preview = h(
    'div',
    { class: 'citation-preview' },
    h('div', { class: 'citation-preview-row' }, !compact && h('span', { class: 'citation-preview-label' }, t('citationPreviewFull')), previewFull),
    !compact && bare,
  );
  const warning = h('div', { class: 'citation-warning', role: 'status', hidden: true });

  const draw = () => {
    const options = { ...config, template: templateText.trim() ? templateText : DEFAULT_TEMPLATE };
    previewFull.replaceChildren('— ', ...renderPieces(citationPieces(config.style, { ...sample(true), ...options })));
    previewBare.replaceChildren('— ', ...renderPieces(citationPieces(config.style, { ...sample(false), ...options })));
    bare.hidden = previewBare.textContent === previewFull.textContent;

    const problems = [];
    if (config.style === 'custom') {
      const unknown = unknownFields(templateText);
      if (unknown.length) problems.push(t('citationUnknownFields', [unknown.join(', ')]));
      if (unbalancedBrackets(templateText)) problems.push(t('citationBrackets'));
      if (templateText.trim() && !/\{url\}/i.test(templateText)) problems.push(t('citationNoUrl'));
    }
    warning.hidden = problems.length === 0;
    warning.replaceChildren(...problems.map((text) => h('p', null, icon('info', { size: 12 }), h('span', null, text))));
  };

  let timer = null;
  const saveTemplate = () => {
    clearTimeout(timer);
    timer = null;
    const value = templateText.trim() && templateText !== DEFAULT_TEMPLATE ? templateText : '';
    save({ citationTemplate: value });
  };
  const input = h('input', {
    class: 'input citation-template',
    type: 'text',
    value: templateText,
    maxlength: TEMPLATE_MAX,
    spellcheck: 'false',
    autocomplete: 'off',
    'aria-label': t('citationTemplate'),
    placeholder: DEFAULT_TEMPLATE,
    oninput: () => {
      templateText = input.value;
      draw();
      clearTimeout(timer);
      timer = setTimeout(saveTemplate, 400);
    },
    onchange: () => saveTemplate(),
  });
  addEventListener('pagehide', () => timer && saveTemplate());

  const insert = (text) => {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.setRangeText(text, start, end, 'end');
    input.focus();
    input.dispatchEvent(new Event('input'));
  };
  const chips = h(
    'div',
    { class: 'citation-chips', role: 'group', 'aria-label': t('citationFields') },
    TEMPLATE_FIELDS.map((name) =>
      h(
        'button',
        { class: 'citation-chip', type: 'button', title: t(`citationField_${name}`), onclick: () => insert(`{${name}}`) },
        `{${name}}`,
      ),
    ),
    h(
      'button',
      { class: 'citation-chip citation-chip-plain', type: 'button', title: t('citationOptionalHint'), onclick: () => insert('[]') },
      '[ ]',
    ),
  );
  const reset = h(
    'button',
    {
      class: 'btn btn-ghost btn-sm citation-reset',
      type: 'button',
      onclick: () => {
        input.value = DEFAULT_TEMPLATE;
        templateText = DEFAULT_TEMPLATE;
        draw();
        saveTemplate();
      },
    },
    t('citationReset'),
  );

  const dateExample = (format) => formatDate(SAMPLE_DATE, format, locale);
  // In English the two long formats read the same, so only one is offered.
  const dateFormats = DATE_FORMATS.filter((format) => format !== 'long-en' || dateExample('long-en') !== dateExample('long'));
  if (!dateFormats.includes(config.dateFormat)) config.dateFormat = 'long';
  const custom = h(
    'div',
    { class: 'citation-custom', hidden: config.style !== 'custom' },
    compact
      ? h(
        'button',
        {
          class: 'btn btn-outline btn-sm',
          type: 'button',
          onclick: () => api.tabs.create({ url: api.runtime.getURL('dashboard.html#settings') }),
        },
        icon('open', { size: 14 }),
        t('citationEditInDashboard'),
      )
      : [
        h('div', { class: 'citation-template-row' }, input, reset),
        chips,
        h('p', { class: 'setting-sublabel' }, t('citationTemplateHint')),
        warning,
        field(
          t('citationDateFormat'),
          segmented(
            dateFormats.map((value) => ({ value, label: dateExample(value) })),
            config.dateFormat,
            (citationDate) => {
              config.dateFormat = citationDate;
              draw();
              save({ citationDate });
            },
            { ariaLabel: t('citationDateFormat') },
          ),
        ),
        field(
          t('citationAuthorFormat'),
          segmented(
            AUTHOR_FORMATS.map((value) => ({ value, label: AUTHOR_EXAMPLES[value] })),
            config.authorFormat,
            (citationAuthor) => {
              config.authorFormat = citationAuthor;
              draw();
              save({ citationAuthor });
            },
            { ariaLabel: t('citationAuthorFormat') },
          ),
        ),
        field(
          t('citationItalic'),
          toggle(config.italicTitle, t('citationItalic'), (citationItalic) => {
            config.italicTitle = citationItalic;
            draw();
            save({ citationItalic });
          }),
        ),
      ],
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
      config.style,
      (style) => {
        config.style = style;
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
