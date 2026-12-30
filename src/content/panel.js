import { colorById } from '../shared/constants.js';
import { h } from '../shared/dom.js';
import { formatNumber, t } from '../shared/i18n.js';
import { icon } from '../shared/icons.js';
import { renderMarkdown } from '../shared/markdown.js';
import { createFrameEditor } from './frame-editor.js';

const NOTE_SAVE_DELAY = 800;

export function createPanel({ shadowRoot, handlers }) {
  let el = null;
  let model = { items: [], orphans: [], pageNote: '' };
  let refs = null;
  let noteTimer = null;
  let savedNote = '';

  function iconButton(name, label, onclick) {
    return h('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, onclick }, icon(name, { size: 16 }));
  }

  function confirmIcon(button, name) {
    button.replaceChildren(icon('tick', { size: 16 }));
    setTimeout(() => button.replaceChildren(icon(name, { size: 16 })), 1500);
  }

  function saveNote() {
    clearTimeout(noteTimer);
    if (!refs || refs.note.value === savedNote) return;
    const previous = savedNote;
    savedNote = refs.note.value;
    const state = refs.noteState;
    Promise.resolve(handlers.onPageNoteSave(savedNote)).then(
      () => {
        state.textContent = t('panelSaved');
        setTimeout(() => (state.textContent = ''), 1500);
      },
      (err) => {
        console.error('Annotator: saving the page note failed', err);
        savedNote = previous;
        state.textContent = t('toastSaveFailed');
      },
    );
  }

  function build() {
    const note = createFrameEditor({
      variant: 'panel',
      value: model.pageNote,
      placeholder: t('pageNotePlaceholder'),
      label: t('pageNoteLabel'),
      openTip: t('mdOpenLink'),
      openKeys: `mod+${t('mdClick')}`,
      onInput: () => {
        clearTimeout(noteTimer);
        noteTimer = setTimeout(saveNote, NOTE_SAVE_DELAY);
      },
      onBlur: saveNote,
      onSubmit: saveNote,
      onEscape: () => close(),
    });

    const copyAll = iconButton('copy', t('panelCopyAll'), async () => {
      if (await handlers.onCopyAll()) confirmIcon(copyAll, 'copy');
    });

    refs = {
      note,
      noteState: h('span', { class: 'panel-hint', 'aria-live': 'polite' }),
      count: h('span', { class: 'panel-count' }),
      list: h('div', { class: 'panel-list-wrap' }),
    };

    el = h(
      'aside',
      { class: 'layer panel', role: 'complementary', 'aria-label': t('panelTitle') },
      h(
        'header',
        { class: 'panel-head' },
        h('div', { class: 'panel-title' }, icon('panel', { size: 16 }), h('span', null, t('panelTitle')), refs.count),
        h('div', { class: 'head-actions' }, copyAll, iconButton('close', t('actionClose'), () => close())),
      ),
      h(
        'div',
        { class: 'panel-body' },
        h(
          'section',
          { class: 'panel-section' },
          h('p', { class: 'panel-label' }, icon('pageNote', { size: 14 }), t('pageNoteLabel'), refs.noteState),
          note.el,
        ),
        refs.list,
      ),
    );

    // Keep the page selection alive so "pin to selection" can read it.
    el.addEventListener('mousedown', (e) => {
      if (e.target.closest('button, .panel-item')) e.preventDefault();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });
  }

  function itemBody(annotation) {
    const note = annotation.note?.trim()
      ? h('div', { class: 'panel-md', onclick: (e) => e.target.closest('a') && e.stopPropagation() }, renderMarkdown(annotation.note, { conceal: true }))
      : null;
    return [h('p', { class: 'panel-quote' }, annotation.quote?.exact ?? ''), note];
  }

  function item(annotation) {
    const go = () => handlers.onGo(annotation.id);
    return h(
      'li',
      {
        class: 'panel-item',
        tabindex: '0',
        role: 'button',
        style: { '--swatch': colorById(annotation.color).swatch },
        onclick: go,
        onkeydown: (e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            go();
          }
        },
      },
      itemBody(annotation),
    );
  }

  function deleteButton(annotation) {
    const resting = () => [icon('delete', { size: 14 })];
    const button = h(
      'button',
      {
        class: 'btn-outline btn-xs btn-delete',
        type: 'button',
        title: t('actionDelete'),
        'aria-label': t('actionDelete'),
        onclick: () => {
          if (button.dataset.armed !== undefined) {
            handlers.onDelete(annotation.id);
            return;
          }
          button.dataset.armed = '';
          button.replaceChildren(icon('delete', { size: 14 }), t('panelDeleteConfirm'));
          setTimeout(() => {
            if (!button.isConnected) return;
            delete button.dataset.armed;
            button.replaceChildren(...resting());
          }, 3000);
        },
      },
      ...resting(),
    );
    return button;
  }

  function orphanItem(annotation, hint) {
    const kept = !!annotation.lostAck;
    const pin = h(
      'button',
      {
        class: 'btn-outline btn-xs btn-pin',
        type: 'button',
        onclick: () => {
          const result = handlers.onReanchor(annotation.id);
          if (result?.ok) return;
          hint.dataset.alert = '';
          setTimeout(() => delete hint.dataset.alert, 2500);
        },
      },
      icon('pin', { size: 14 }),
      t('actionReanchor'),
    );
    return h(
      'li',
      { class: ['panel-item', 'orphan', kept && 'kept'], style: { '--swatch': colorById(annotation.color).swatch } },
      itemBody(annotation),
      h(
        'div',
        { class: ['panel-item-actions', kept && 'plain'] },
        pin,
        !kept &&
        h(
          'button',
          {
            class: 'btn-outline btn-xs',
            type: 'button',
            onclick: () => handlers.onKeep(annotation.id),
          },
          t('actionKeepLost'),
        ),
        !kept && h('span', { class: 'panel-item-spacer' }),
        !kept && deleteButton(annotation),
      ),
    );
  }

  function render() {
    const { items, orphans, pageNote } = model;
    const total = items.length + orphans.length;
    refs.count.textContent = total ? formatNumber(total) : '';

    const editing = refs.note.focused || refs.note.value !== savedNote;
    if (!editing && pageNote !== savedNote) {
      refs.note.value = pageNote;
      savedNote = pageNote;
    }

    const hint = h('p', { class: 'panel-hint' }, t('panelOrphansHint'));
    const sections = [];
    if (items.length) sections.push(h('ol', { class: 'panel-list' }, items.map(item)));
    else if (!orphans.length) sections.push(h('p', { class: 'panel-empty' }, t('panelEmpty')));
    if (orphans.length) {
      sections.push(
        h(
          'section',
          { class: 'panel-section panel-orphans' },
          h('p', { class: 'panel-label warn' }, icon('alert', { size: 14 }), t('panelOrphansTitle', formatNumber(orphans.length))),
          hint,
          h('ol', { class: 'panel-list' }, orphans.map((a) => orphanItem(a, hint))),
        ),
      );
    }
    refs.list.replaceChildren(...sections);
  }

  function open() {
    if (el) return;
    build();
    savedNote = model.pageNote;
    refs.note.value = model.pageNote;
    shadowRoot().append(el);
    render();
  }

  function slideOut(panel) {
    panel.style.pointerEvents = 'none';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panel.remove();
      return;
    }
    panel.dataset.closing = '';
    const finish = () => panel.remove();
    panel.addEventListener('animationend', (e) => e.target === panel && finish());
    setTimeout(finish, 250);
  }

  function close() {
    if (!el) return;
    saveNote();
    slideOut(el);
    el = null;
    refs = null;
    handlers.onClose?.();
  }

  return {
    open,
    close,
    flush: saveNote,
    toggle: () => (el ? close() : open()),
    update(next) {
      model = next;
      if (el) render();
    },
    get isOpen() {
      return !!el;
    },
  };
}
