import { citationOf } from './cite.js';
import { copyRich } from './clipboard.js';
import { h } from './dom.js';
import { clipboardSnippet, sourcePieces } from './exchange.js';
import { t, uiLanguage } from './i18n.js';
import { icon } from './icons.js';

const GAP = 6;
const EDGE = 8;
const FORMATS = () => [
  ['link', t('citationLink')],
  ['apa', 'APA'],
  ['mla', 'MLA'],
  ['custom', t('citationCustom')],
];

const PART_ICONS = { cited: 'quoteSource', quote: 'quote', source: 'link' };

function shortAddress(url) {
  const text = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return text.length > 40 ? `${text.slice(0, 24)}…${text.slice(-13)}` : text;
}

let active = null;
let dismissed = { anchor: null, at: 0 };

export const copyMenuOpen = () => !!active;
export const closeCopyMenu = () => active?.close();

export function openCopyMenu(anchor, { root = document.body, annotation, page, settings, save, openTemplate, onCopied }) {
  const again = active?.anchor === anchor || (dismissed.anchor === anchor && Date.now() - dismissed.at < 300);
  closeCopyMenu();
  if (again) return;

  const citation = citationOf(settings, uiLanguage());
  let includeNote = settings?.citationNote === true;

  const preview = h('p', { class: 'copy-preview', 'aria-live': 'polite' });
  const editTemplate =
    openTemplate &&
    h(
      'button',
      {
        class: 'copy-template',
        type: 'button',
        onclick: () => {
          close();
          openTemplate();
        },
      },
      icon('noteEdit', { size: 12 }),
      t('citationEdit'),
    );

  const source = h('div', { class: 'copy-source' }, preview, editTemplate);
  const failed = h('p', { class: 'copy-failed', role: 'alert', hidden: true });

  const formats = FORMATS().map(([value, label]) =>
    h(
      'button',
      {
        type: 'button',
        class: 'copy-format',
        dataset: { value },
        onclick: () => {
          citation.style = value;
          save?.({ citationStyle: value });
          draw();
          place();
        },
      },
      label,
    ),
  );

  function draw() {
    for (const button of formats) button.setAttribute('aria-pressed', String(button.dataset.value === citation.style));
    preview.replaceChildren(
      ...sourcePieces(annotation, page, citation).map((p) => {
        if (p.url) return h('span', { class: 'copy-link' }, citation.style === 'link' ? p.label : shortAddress(p.label));
        return p.italic ? h('i', null, p.text) : document.createTextNode(p.text);
      }),
    );
    if (citation.style === 'link') preview.append(h('span', { class: 'copy-address' }, shortAddress(page.url)));
    if (editTemplate) editTemplate.hidden = citation.style !== 'custom';
  }

  function reserveSource() {
    const { style } = citation;
    const heights = FORMATS().map(([value]) => {
      citation.style = value;
      draw();
      return source.offsetHeight;
    });
    citation.style = style;
    source.style.minHeight = `${Math.max(...heights)}px`;
  }

  const action = (part, label) =>
    h(
      'button',
      {
        class: 'copy-item',
        type: 'button',
        dataset: { part },
        onclick: async () => {
          const snippet = clipboardSnippet(annotation, page, citation, { part, includeNote, noteLabel: t('noteLabel') });
          const ok = await copyRich(snippet, root);
          if (ok) {
            close();
            onCopied?.();
            return;
          }
          failed.textContent = t('toastCopyFailed');
          failed.hidden = false;
          place();
        },
      },
      icon(PART_ICONS[part], { size: 14 }),
      label,
    );

  const items = [action('cited', t('copyCited')), action('quote', t('copyQuoteOnly')), action('source', t('copySourceOnly'))];
  const noteToggle =
    !!annotation.note?.trim() &&
    h(
      'label',
      { class: 'copy-note' },
      h('input', {
        type: 'checkbox',
        checked: includeNote,
        onchange: (e) => {
          includeNote = e.target.checked;
          save?.({ citationNote: includeNote });
        },
      }),
      t('copyWithNote'),
    );

  const menu = h(
    'div',
    { class: 'copy-menu', popover: 'auto', role: 'dialog', 'aria-label': t('actionCopyQuote') },
    h('div', { class: 'copy-formats', role: 'group', 'aria-label': t('copyFormat') }, formats),
    source,
    noteToggle,
    h('div', { class: 'copy-items' }, items),
    failed,
  );

  function place() {
    const rect = anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    menu.style.maxHeight = `${vh - EDGE * 2}px`;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const below = rect.bottom + GAP;
    const top = below + height <= vh - EDGE ? below : rect.top - GAP - height;
    menu.style.left = `${Math.round(Math.max(EDGE, Math.min(rect.right - width, vw - width - EDGE)))}px`;
    menu.style.top = `${Math.round(Math.max(EDGE, Math.min(top, vh - height - EDGE)))}px`;
  }

  function close() {
    if (active?.menu !== menu) return;
    active = null;
    window.removeEventListener('scroll', follow, true);
    window.removeEventListener('resize', follow);
    anchor.setAttribute('aria-expanded', 'false');
    const focused = menu.contains(menu.getRootNode().activeElement);
    menu.remove();
    if (focused) anchor.focus({ preventScroll: true });
  }

  const follow = (e) => {
    if (e.target !== menu) place();
  };

  menu.addEventListener('toggle', (e) => {
    if (e.newState !== 'closed' || active?.menu !== menu) return;
    dismissed = { anchor, at: Date.now() };
    close();
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const at = items.indexOf(menu.getRootNode().activeElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    }
  });

  (anchor.closest('dialog[open]') ?? root).append(menu);
  menu.showPopover();
  active = { menu, anchor, close };
  anchor.setAttribute('aria-expanded', 'true');
  reserveSource();
  draw();
  place();
  window.addEventListener('scroll', follow, true);
  window.addEventListener('resize', follow);
  items[0].focus({ preventScroll: true });
}
