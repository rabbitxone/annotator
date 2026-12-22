import { citationOf, DEFAULT_TEMPLATE, partsTemplate, templateParts } from '../../shared/cite.js';
import { h } from '../../shared/dom.js';
import { t, uiLanguage } from '../../shared/i18n.js';
import { icon } from '../../shared/icons.js';
import { citationDialog, citationExample } from './citation-dialog.js';

export function citationSetting(settings, { save, settingItem }) {
  const locale = uiLanguage();
  let config = citationOf(settings, locale);

  const preview = h('p', { class: 'citation-preview-text', 'aria-live': 'polite' });
  const edit = h(
    'button',
    {
      class: 'btn btn-outline btn-sm citation-edit',
      type: 'button',
      onclick: async () => {
        const next = await citationDialog(config, locale);
        if (!next) return;
        config = next;
        draw();
        const { template } = next;
        save({
          citationTemplate: template.trim() && template !== DEFAULT_TEMPLATE && template !== partsTemplate(templateParts(DEFAULT_TEMPLATE)) ? template : '',
          citationDate: next.dateFormat,
          citationAuthor: next.authorFormat,
          citationItalic: next.italicTitle,
        });
      },
    },
    icon('noteEdit', { size: 14 }),
    t('citationEdit'),
  );
  const draw = () => preview.replaceChildren(...citationExample({ ...config, style: 'custom' }));

  const item = settingItem('copy', t('settingCitation'), t('settingCitationHint'), edit);
  item.append(h('div', { class: 'citation-extra' }, preview));
  draw();
  return item;
}
