import { h } from './dom.js';

// A page's window.find() searches closed shadow roots, so it can rebuild text there by guessing it piece by piece.
// It skips CSS generated content, so private text in UI hosted on a page is drawn that way instead of as text nodes.
export const CONCEAL_CSS = '[data-concealed]::before { content: attr(data-concealed); }\n';

export const concealed = (text, props = {}) => h('span', { ...props, 'data-concealed': String(text ?? '') });
