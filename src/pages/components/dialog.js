import { h } from '../../shared/dom.js';
import { t } from '../../shared/i18n.js';
import { afterAnimations, reducedMotion } from '../../shared/motion.js';

let ids = 0;

export function buildDialog({ className = '', title, body, actions, role = 'dialog' }) {
  const titleId = `dialog-title-${++ids}`;
  return h(
    'dialog',
    { class: ['dialog', className], role: role === 'dialog' ? null : role, 'aria-labelledby': titleId },
    h('div', { class: 'dialog-head' }, h('h2', { class: 'dialog-title', id: titleId }, title)),
    h(
      'div',
      { class: 'dialog-panel' },
      [body].flat().some(Boolean) && h('div', { class: 'dialog-body' }, body),
      h('div', { class: 'dialog-actions' }, actions),
    ),
  );
}

export function closeDialog(dialog, value = '') {
  if (!dialog.open || dialog.dataset.closing != null) return;
  dialog.dataset.closing = '';
  afterAnimations(dialog, () => {
    delete dialog.dataset.closing;
    if (dialog.open) dialog.close(value);
  }, 250);
}

function smoothHeight(dialog) {
  const body = dialog.querySelector('.dialog-body');
  if (!body || reducedMotion() || !globalThis.ResizeObserver) return;
  const sections = [...(body.querySelector(':scope > [data-sections]') ?? body).children];
  const timing = { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' };
  const boxes = new Map();
  let height = 0;
  let animation = null;
  const observer = new ResizeObserver(() => {
    const from = animation ? dialog.offsetHeight : height;
    animation?.cancel();
    animation = null;
    height = dialog.offsetHeight;
    delete dialog.dataset.resizing;
    for (const el of sections) {
      const was = boxes.get(el);
      const now = { top: el.offsetTop, height: el.offsetHeight };
      boxes.set(el, now);
      if (!was || !now.height) continue;
      if (was.height && was.top !== now.top) el.animate([{ transform: `translateY(${was.top - now.top}px)` }, { transform: 'none' }], timing);
      const grown = now.height - was.height;
      if (grown > 0) el.animate([{ clipPath: `inset(0 0 ${grown}px 0)`, opacity: was.height ? 1 : 0 }, { clipPath: 'inset(0 0 0 0)', opacity: 1 }], timing);
    }
    if (!from || from === height) return;
    dialog.dataset.resizing = '';
    const run = dialog.animate([{ height: `${from}px` }, { height: `${height}px` }], timing);
    animation = run;
    run.finished.then(
      () => {
        if (animation !== run) return;
        animation = null;
        delete dialog.dataset.resizing;
      },
      () => { },
    );
  });
  for (const el of sections) observer.observe(el);
  dialog.addEventListener('close', () => observer.disconnect());
}

export function showDialog(dialog) {
  dialog.addEventListener('cancel', (e) => {
    // Chrome won't let a second Esc in a row be held back; then the dialog just closes.
    if (!e.cancelable) return;
    e.preventDefault();
    closeDialog(dialog, 'cancel');
  });
  document.body.append(dialog);
  dialog.showModal();
  smoothHeight(dialog);
}

export function confirmDialog({ title, text, confirmLabel = t('actionDelete'), danger = true }) {
  return new Promise((resolve) => {
    const cancel = h('button', { class: 'btn btn-outline', type: 'button', onclick: () => closeDialog(dialog, 'cancel') }, t('actionCancel'));
    const dialog = buildDialog({
      className: 'dialog-confirm',
      role: 'alertdialog',
      title,
      body: text && h('p', { class: 'dialog-text' }, text),
      actions: [
        cancel,
        h('button', { class: ['btn', danger ? 'btn-danger' : 'btn-primary'], type: 'button', onclick: () => closeDialog(dialog, 'confirm') }, confirmLabel),
      ],
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'confirm');
    });
    showDialog(dialog);
    // The safe choice has focus, so Enter alone never deletes
    cancel.focus();
  });
}
