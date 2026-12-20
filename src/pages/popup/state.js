import { copyText } from '../../shared/clipboard.js';
import { quoteSnippet } from '../../shared/exchange.js';
import { uiLanguage } from '../../shared/i18n.js';
import { citationOf } from '../../shared/cite.js';
import { updateAnnotation } from '../../shared/store.js';
import { annotationMatches } from '../../shared/search.js';
import { confirmAndDelete } from '../components/actions.js';
import { annotationCard } from '../components/card.js';

export const state = {
  tab: 'page',
  query: '',
  tabId: null,
  tabTitle: '',
  pageUrl: null,
  page: null,
  pages: null,
  recent: null,
  orphans: new Set(),
  fileAccess: null,
  fileNotice: null,
  readerHint: undefined,
  whatsNew: null,
  pdf: false,
  inReader: false,
  tabHidden: false,
  appLike: false,
  settings: null,
  editing: false,
  dirty: false,
};

let renderHook = () => { };
export const onRender = (fn) => (renderHook = fn);
export const render = () => renderHook();

export function renderSoon() {
  if (state.editing) state.dirty = true;
  else render();
}

export function setEditing(editing) {
  state.editing = editing;
  if (!editing && state.dirty) render();
}

export function matches(annotation, page) {
  return annotationMatches(state.query, annotation, page);
}

export function card(annotation, page, extra) {
  return annotationCard(annotation, page, {
    query: state.query,
    onSave: (patch) => updateAnnotation(page.url, annotation.id, patch),
    onDelete: () => confirmAndDelete([{ annotation, page }]),
    onCopy: () => copyText(quoteSnippet(annotation, page, citationOf(state.settings, uiLanguage()))),
    onEditingChange: setEditing,
    ...extra,
  });
}
