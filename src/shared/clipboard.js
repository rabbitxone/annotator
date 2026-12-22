export async function copyText(text, root = document.body) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
  root.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export async function copyRich({ text, html }, root = document.body) {
  try {
    const type = (mime, value) => new Blob([value], { type: mime });
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': type('text/plain', text), 'text/html': type('text/html', html) })]);
    return true;
  } catch { }
  let done = false;
  const fill = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    e.clipboardData.setData('text/plain', text);
    e.clipboardData.setData('text/html', html);
    done = true;
  };
  window.addEventListener('copy', fill, true);
  try {
    document.execCommand('copy');
  } catch { } finally {
    window.removeEventListener('copy', fill, true);
  }
  return done || copyText(text, root);
}
