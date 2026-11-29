import { h } from './dom.js';
import { t } from './i18n.js';
import { icon } from './icons.js';
import { formatKeys } from './platform.js';

const SYNTAX = [
  ['**bold**', 'mdBold'],
  ['*italic*', 'mdItalic'],
  ['`code`', 'mdCode'],
  ['[text](https://…)', 'mdLink'],
  ['- item  1. item', 'mdList'],
  ['\\*', 'mdEscape'],
];

let count = 0;

export function markdownHelp({ onToggle = () => {}, onFrame = () => {} } = {}) {
  const describe = (label) => (label === 'mdLink' ? t('mdLinkOpen', formatKeys(['mod'])) : t(label));
  const id = `md-help-${++count}`;
  const help = h(
    'div',
    { class: 'md-help', id, hidden: true },
    h('p', { class: 'md-help-title' }, t('mdSupported')),
    h('dl', null, ...SYNTAX.flatMap(([syntax, label]) => [h('dt', null, h('code', null, syntax)), h('dd', null, describe(label))])),
  );
  let open = false;
  function setOpen(next) {
    open = next;
    button.setAttribute('aria-expanded', String(open));
    help.getAnimations().forEach((a) => a.cancel());
    if (open) help.hidden = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      help.hidden = !open;
      onFrame();
      return;
    }
    const style = getComputedStyle(help);
    const full = {
      height: `${help.scrollHeight}px`,
      opacity: 1,
      paddingTop: style.paddingTop,
      paddingBottom: style.paddingBottom,
      marginTop: style.marginTop,
      marginBottom: style.marginBottom,
    };
    const shut = { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px' };
    help.style.overflow = 'hidden';
    const motion = help.animate(open ? [shut, full] : [full, shut], {
      duration: 260,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });
    const follow = () => {
      onFrame();
      if (motion.playState === 'running') requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
    motion.finished.then(
      () => {
        help.style.overflow = '';
        if (!open) help.hidden = true;
        onFrame();
      },
      () => { },
    );
  }

  const button = h(
    'button',
    {
      class: 'icon-btn md-btn',
      type: 'button',
      title: t('mdSupported'),
      'aria-label': t('mdSupported'),
      'aria-expanded': 'false',
      'aria-controls': id,
      onclick: () => {
        setOpen(!open);
        onToggle(open);
      },
    },
    icon('markdown', { size: 18 }),
  );
  return { button, help };
}
