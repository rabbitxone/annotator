import { api } from '../../shared/api.js';
import { openCopyMenu } from '../../shared/copy-menu.js';
import { updateSettings } from '../../shared/store.js';

export function openCopy(anchor, { annotation, page, settings, onCopied }) {
  openCopyMenu(anchor, {
    annotation,
    page,
    settings,
    onCopied,
    save: (patch) => {
      Object.assign(settings, patch);
      updateSettings(patch);
    },
    openTemplate: () => {
      if (location.pathname.endsWith('/dashboard.html')) location.hash = 'citation';
      else api.tabs.create({ url: api.runtime.getURL('dashboard.html#citation') });
    },
  });
}
