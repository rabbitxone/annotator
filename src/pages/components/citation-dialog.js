import {
  AUTHOR_FORMATS,
  citationPieces,
  DATE_FORMATS,
  cleanText,
  DEFAULT_TEMPLATE,
  formatDate,
  formatPerson,
  insertTemplatePart,
  moveTemplatePart,
  partsTemplate,
  TEMPLATE_FIELDS,
  templateParts,
} from '../../shared/cite.js';
import { h } from '../../shared/dom.js';
import { t } from '../../shared/i18n.js';
import { icon } from '../../shared/icons.js';
import { reducedMotion } from '../../shared/motion.js';
import { buildDialog, closeDialog, showDialog } from './dialog.js';
import { dropdown } from './dropdown.js';
import { toggle } from './toggle.js';

const SAMPLE_DATE = '2024-03-07';
const SAMPLE_AUTHOR = 'Jan Kowalski';
const SAMPLE_PERSON = { given: ['Jan'], family: 'Kowalski', suffix: '' };

const sample = (full) => ({
  authors: full ? [SAMPLE_AUTHOR] : [],
  site: 'Example Blog',
  title: t('citationSampleTitle'),
  published: full ? SAMPLE_DATE : '',
  accessed: new Date().toISOString().slice(0, 10),
  url: 'https://example.com/notes',
});

export function citationExample(config, { full = true } = {}) {
  const template = config.template?.trim() ? config.template : DEFAULT_TEMPLATE;
  const pieces = citationPieces(config.style, { ...sample(full), ...config, template });
  return ['— ', ...pieces.map((p) => (p.url ? h('span', { class: 'citation-url' }, p.label) : p.italic ? h('em', null, p.text) : p.text))];
}

function row(label, control) {
  return h('div', { class: 'option-row' }, h('span', { class: 'option-label' }, label), control);
}

const PART_TEXT_MAX = 40;
const fieldName = (field) => t(`citationCard_${field}`);

export function citationDialog(initial, locale) {
  return new Promise((resolve) => {
    const config = { ...initial, style: 'custom', template: initial.template || DEFAULT_TEMPLATE };
    let parts = templateParts(config.template);
    let selected = null;

    const full = h('p', { class: 'citation-preview-text', 'aria-live': 'polite' });
    const bare = h('p', { class: 'citation-preview-text' });
    const previewRow = (label, text) => h('div', { class: 'citation-preview-row' }, h('span', { class: 'citation-preview-label' }, label), text);
    const bareRow = previewRow(t('citationPreviewBare'), bare);
    const cards = h('div', { class: 'citation-cards', role: 'group', 'aria-label': t('citationTemplate') });
    const adders = h('div', { class: 'citation-adders' });
    const note = h('div', { class: 'citation-note', role: 'status' });
    const panel = h('div', { class: 'citation-panel' });
    const save = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => closeDialog(dialog, 'confirm') }, t('actionSave'));

    const draw = () => {
      full.replaceChildren(...citationExample(config));
      bare.replaceChildren(...citationExample(config, { full: false }));
      bareRow.hidden = bare.textContent === full.textContent;
    };

    const update = () => {
      config.template = partsTemplate(parts);
      renderCards();
      renderAdders();
      save.disabled = parts.length === 0;
      full.parentElement.parentElement.hidden = parts.length === 0;
      draw();
    };

    const select = (part, focus) => {
      selected = part;
      renderCards();
      renderPanel();
      if (focus) cards.children[parts.indexOf(part)]?.focus();
    };

    const cardOf = (part) => cards.children[parts.indexOf(part)];

    const slide = (change, lifted) => {
      const before = new Map(parts.map((part) => [part, cardOf(part)?.getBoundingClientRect()]));
      change();
      if (reducedMotion()) return;
      const timing = lifted ? { duration: 320, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' } : { duration: 200, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' };
      for (const part of parts) {
        const card = cardOf(part);
        if (!card) continue;
        const from = before.get(part);
        if (!from) {
          card.animate([{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'none' }], timing);
          continue;
        }
        const to = card.getBoundingClientRect();
        const dx = from.left - to.left;
        const dy = from.top - to.top;
        if (!dx && !dy) continue;
        const frames = [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }];
        if (part === lifted) {
          frames.splice(1, 0, { transform: `translate(${dx / 2}px, ${dy / 2}px) scale(1.08)`, boxShadow: 'var(--shadow-lg)', offset: 0.5 });
          frames[0].zIndex = frames[1].zIndex = frames[2].zIndex = 1;
        }
        card.animate(frames, timing);
      }
    };

    const move = (part, to, focus) => {
      const from = parts.indexOf(part);
      if (to < 0 || to >= parts.length || to === from) return;
      const tool = document.activeElement?.closest('.citation-tool')?.getAttribute('aria-label');
      slide(() => {
        moveTemplatePart(parts, from, to);
        update();
      }, part);
      renderPanel();
      if (focus) cards.children[to].focus();
      else if (tool) panel.querySelector(`[aria-label="${tool}"]:not(:disabled)`)?.focus();
    };

    const remove = (part) => {
      parts = parts.filter((p) => p !== part);
      selected = null;
      update();
      renderPanel();
      adders.querySelector('button')?.focus();
    };

    const newPart = (field) => ({ ...(templateParts(DEFAULT_TEMPLATE).find((p) => p.field === field) ?? { field, before: ', ', after: '' }) });

    const add = (field) => {
      const part = newPart(field);
      insertTemplatePart(parts, part, parts.length);
      update();
      select(part, true);
    };

    let dragged = false;
    let held = null;
    const startDrag = (e, part, source) => {
      if (e.button !== 0) return;
      const origin = source ?? e.currentTarget;
      const isNew = !!source;
      const { clientX, clientY } = e;
      const start = parts.slice();
      const from = start.indexOf(part);
      const texts = new Map([...start, part].map((p) => [p, { before: p.before, after: p.after }]));
      let at = isNew ? null : from;
      let ghost = null;
      let grab = null;
      dragged = false;

      const arrange = (index) => {
        at = index;
        parts = start.slice();
        for (const [p, text] of texts) Object.assign(p, text);
        if (isNew && index !== null) insertTemplatePart(parts, part, index);
        else if (!isNew && index === null) parts.splice(from, 1);
        else if (!isNew && index !== from) moveTemplatePart(parts, from, index);
        config.template = partsTemplate(parts);
        renderCards();
        draw();
      };

      const place = (x, y) => Object.assign(ghost.style, { left: `${x - grab.x}px`, top: `${y - grab.y}px` });
      const shape = () => {
        const kind = at !== null ? 'card' : isNew ? 'add' : 'remove';
        const morph = ghost.dataset.kind && !reducedMotion();
        const width = ghost.offsetWidth;
        const height = ghost.offsetHeight;
        ghost.getAnimations().forEach((animation) => animation.cancel());
        ghost.dataset.kind = kind;
        ghost.className = `citation-card citation-ghost is-${kind}`;
        if (kind === 'card') ghost.replaceChildren(...cardContent(part));
        else {
          ghost.replaceChildren(
            icon(kind === 'add' ? 'add' : 'delete', { size: 12 }),
            h('span', { class: 'citation-card-name' }, kind === 'add' ? fieldName(part.field) : t('citationDragRemove')),
          );
        }
        const to = { width: `${ghost.offsetWidth}px`, height: `${ghost.offsetHeight}px` };
        grab.x = Math.min(grab.x, ghost.offsetWidth - 12);
        if (morph) ghost.animate([{ width: `${width}px`, height: `${height}px` }, to], { duration: 140, easing: 'ease-out' });
      };
      const lift = () => {
        Object.assign(dialog.style, { marginTop: `${dialog.getBoundingClientRect().top}px`, marginBottom: 'auto' });
        const rect = origin.getBoundingClientRect();
        grab = { x: clientX - rect.left, y: clientY - rect.top };
        ghost = h('div', { 'aria-hidden': 'true' });
        dialog.append(ghost);
        shape();
        if (isNew) origin.classList.add('lifted');
        cards.style.minHeight = `${cards.offsetHeight}px`;
        held = part;
        renderCards();
        dialog.classList.add('citation-dragging');
      };
      const overBox = (x, y) => {
        const box = cards.getBoundingClientRect();
        const reach = at === null ? 6 : 22;
        return x >= box.left - reach && x <= box.right + reach && y >= box.top - reach && y <= box.bottom + reach;
      };
      const slot = (x, y) => {
        const all = [...cards.children];
        if (!all.length) return 0;
        const box = cards.getBoundingClientRect();
        const last = all[all.length - 1];
        const px = x - box.left - cards.clientLeft;
        const py = Math.max(all[0].offsetTop, Math.min(y - box.top - cards.clientTop, last.offsetTop + last.offsetHeight - 1));
        return all.filter((card, i) => {
          if (parts[i] === part || py < card.offsetTop) return false;
          return py > card.offsetTop + card.offsetHeight || px > card.offsetLeft + card.offsetWidth / 2;
        }).length;
      };

      const onMove = (ev) => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - clientX, ev.clientY - clientY) < 5) return;
          dragged = true;
          lift();
        }
        const index = overBox(ev.clientX, ev.clientY) ? slot(ev.clientX, ev.clientY) : null;
        if (index !== at) {
          slide(() => arrange(index));
          shape();
        }
        place(ev.clientX, ev.clientY);
      };
      const onUp = (ev) => {
        removeEventListener('pointermove', onMove);
        removeEventListener('pointerup', onUp);
        removeEventListener('pointercancel', onUp);
        if (!ghost) return;
        setTimeout(() => (dragged = false));
        if (ev.type === 'pointercancel') {
          arrange(isNew ? null : from);
          shape();
        }
        held = null;
        dialog.classList.remove('citation-dragging');
        cards.style.minHeight = '';
        if (at === null && selected === part) selected = null;
        const pinned = dialog.getBoundingClientRect().top;
        update();
        renderPanel();
        const middle = Math.max(16, (innerHeight - dialog.offsetHeight) / 2);
        Object.assign(dialog.style, { marginTop: '', marginBottom: '' });
        if (!reducedMotion()) {
          dialog.animate(
            [
              { marginTop: `${pinned}px`, marginBottom: 'auto' },
              { marginTop: `${middle}px`, marginBottom: 'auto' },
            ],
            { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
          );
        }

        const card = at === null ? null : cardOf(part);
        const home = card ?? (isNew ? adders.querySelector(`[data-field="${part.field}"]`) : null);
        const land = () => {
          ghost.remove();
          card?.classList.remove('placeholder');
        };
        if (reducedMotion()) return land();
        card?.classList.add('placeholder');
        let end = { opacity: 0, transform: 'scale(0.7)' };
        if (home) {
          const rect = home.getBoundingClientRect();
          end = { left: `${rect.left}px`, top: `${rect.top}px`, transform: 'none' };
        }
        if (home && end.top) {
          const box = dialog.getBoundingClientRect();
          end.top = `${home.getBoundingClientRect().top - box.top + middle}px`;
        }
        ghost.animate([{}, end], { duration: 90, easing: 'ease-out', fill: 'forwards' }).finished.then(land, land);
      };
      addEventListener('pointermove', onMove);
      addEventListener('pointerup', onUp);
      addEventListener('pointercancel', onUp);
    };

    const cardContent = (part) =>
      [
        icon('grip', { size: 12, className: 'icon citation-card-grip' }),
        part.before && h('span', { class: 'citation-card-text' }, part.before),
        h('span', { class: 'citation-card-name' }, fieldName(part.field)),
        part.after && h('span', { class: 'citation-card-text' }, part.after),
      ].filter(Boolean);

    function renderCards() {
      const focused = [...cards.children].indexOf(document.activeElement);
      cards.replaceChildren(
        ...parts.map((part) =>
          h(
            'button',
            {
              class: ['citation-card', part === selected && 'selected', part === held && 'placeholder'],
              type: 'button',
              'aria-pressed': String(part === selected),
              'aria-description': t('citationCardKeys'),
              onpointerdown: (e) => startDrag(e, part),
              onclick: () => {
                if (!dragged) select(part === selected ? null : part, true);
              },
              onkeydown: (e) => {
                const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
                if (step) {
                  e.preventDefault();
                  move(part, parts.indexOf(part) + step, true);
                } else if (e.key === 'Delete' || e.key === 'Backspace') {
                  e.preventDefault();
                  remove(part);
                }
              },
            },
            cardContent(part),
          ),
        ),
      );
      if (focused >= 0) cards.children[focused]?.focus();
    }

    function renderAdders() {
      const unused = TEMPLATE_FIELDS.filter((field) => !parts.some((p) => p.field === field));
      adders.hidden = unused.length === 0;
      adders.replaceChildren(
        ...unused.map((field) =>
          h(
            'button',
            {
              class: 'citation-add',
              type: 'button',
              dataset: { field },
              onpointerdown: (e) => startDrag(e, newPart(field), e.currentTarget),
              onclick: () => {
                if (!dragged) add(field);
              },
            },
            icon('add', { size: 12 }),
            fieldName(field),
          ),
        ),
      );
      const noLink = parts.length > 0 && !parts.some((p) => p.field === 'url');
      note.hidden = parts.length > 0 && !noLink;
      note.replaceChildren(icon('info', { size: 14 }), h('span', null, noLink ? t('citationNoUrl') : t('citationEmpty')));
    }

    const dateExample = (format) => formatDate(SAMPLE_DATE, format, locale);
    const examples = DATE_FORMATS.map(dateExample);
    const dateFormats = DATE_FORMATS.filter((format, i) => examples.indexOf(examples[i]) === i);
    config.dateFormat = dateFormats.find((format) => dateExample(format) === dateExample(config.dateFormat));
    const picker = (key, values, example, label) =>
      row(
        label,
        dropdown({
          options: values.map((value) => ({ value, label: example(value) })),
          value: config[key],
          onChange: (value) => {
            config[key] = value;
            draw();
          },
          ariaLabel: label,
          className: 'option-select',
        }),
      );

    function renderPanel() {
      const part = selected;
      if (!part) {
        panel.replaceChildren(h('p', { class: 'choice-hint' }, t('citationCardsHint')));
        return;
      }
      const textInput = (key, label) => {
        const input = h('input', {
          class: 'input citation-part-input',
          type: 'text',
          value: part[key],
          maxlength: PART_TEXT_MAX,
          spellcheck: 'false',
          autocomplete: 'off',
          oninput: () => {
            const value = cleanText(input.value);
            if (value !== input.value) input.value = value;
            part[key] = value;
            update();
          },
          onkeydown: (e) => e.key === 'Enter' && !e.isComposing && closeDialog(dialog, 'confirm'),
        });
        return h('label', { class: 'citation-part' }, h('span', { class: 'citation-preview-label' }, label), input);
      };
      const at = parts.indexOf(part);
      const tool = (name, label, onclick, disabled) =>
        h('button', { class: 'btn btn-ghost btn-sm citation-tool', type: 'button', title: label, 'aria-label': label, disabled, onclick }, icon(name, { size: 14 }));
      const options = {
        author: () => picker('authorFormat', AUTHOR_FORMATS, (value) => formatPerson(SAMPLE_PERSON, value), t('citationDisplayAs')),
        published: () => picker('dateFormat', dateFormats, dateExample, t('citationDisplayAs')),
        accessed: () => picker('dateFormat', dateFormats, dateExample, t('citationDisplayAs')),
        title: () =>
          row(
            t('citationItalic'),
            toggle(config.italicTitle, t('citationItalic'), (on) => {
              config.italicTitle = on;
              draw();
            }),
          ),
      }[part.field];
      panel.replaceChildren(
        h(
          'div',
          { class: 'citation-panel-head' },
          h('span', { class: 'option-label' }, fieldName(part.field)),
          tool('keyLeft', t('citationMoveEarlier'), () => move(part, at - 1), at === 0),
          tool('keyRight', t('citationMoveLater'), () => move(part, at + 1), at === parts.length - 1),
          tool('delete', t('citationRemove'), () => remove(part)),
        ),
        h('div', { class: 'citation-part-row' }, textInput('before', t('citationBefore')), textInput('after', t('citationAfter'))),
        options?.() ?? '',
      );
    }

    const reset = h(
      'button',
      {
        class: 'btn btn-ghost citation-reset',
        type: 'button',
        onclick: () => {
          parts = templateParts(DEFAULT_TEMPLATE);
          selected = null;
          update();
          renderPanel();
        },
      },
      t('citationReset'),
    );

    const preview = h('div', { class: 'citation-preview' }, previewRow(t('citationPreviewFull'), full), bareRow);
    const dialog = buildDialog({
      className: 'citation-dialog',
      title: t('citationTemplate'),
      body: h('div', { class: 'citation-editor', dataset: { sections: '' } }, cards, adders, note, panel, preview),
      actions: [reset, h('button', { class: 'btn btn-outline', type: 'button', onclick: () => closeDialog(dialog, 'cancel') }, t('actionCancel')), save],
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'confirm' ? config : null);
    });

    update();
    renderPanel();
    config.template = initial.template || DEFAULT_TEMPLATE;
    showDialog(dialog);
  });
}
