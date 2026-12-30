// Regression: with the notes panel open, page scripts must not recover note text with window.find().
// Run after `npm run build`: node test/e2e/panel-find.cjs
const { chromium } = require('playwright');
const http = require('http');
const dist = require('path').resolve(__dirname, '../../dist/chrome');

const NOTE = 'pin 4821 for bank `code 77` see [my doctor](https://example.com/dr-who)';
const LOST_NOTE = 'lost secret 5150';
const html = `<!doctype html><html><body><article><p id="p">The quick brown fox jumps over the lazy dog, again and again for a long while.</p></article></body></html>`;

function findInTree(node, test) {
  if (test(node)) return node;
  for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) {
    const found = findInTree(child, test);
    if (found) return found;
  }
  return null;
}

(async () => {
  const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
  const url = `http://localhost:${server.address().port}/`;
  const ctx = await chromium.launchPersistentContext('', {
    headless: false, executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium',
    args: ['--headless=new', `--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--no-sandbox'],
  });
  await ctx.route('https://example.com/**', (route) => route.fulfill({ contentType: 'text/html', body: 'ok' }));
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  await sw.evaluate(async ({ url, NOTE, LOST_NOTE }) => {
    const now = Date.now();
    await chrome.storage.local.set({ schemaVersion: 2, ['page:' + url]: { url, title: 't', updatedAt: now, annotations: [
      { id: 'a1', color: 'yellow', note: NOTE, quote: { exact: 'quick brown', prefix: 'The ', suffix: ' fox' }, createdAt: now, updatedAt: now },
      { id: 'a2', color: 'blue', note: LOST_NOTE, quote: { exact: 'text that is gone', prefix: '', suffix: '' }, createdAt: now, updatedAt: now },
    ] } });
  }, { url, NOTE, LOST_NOTE });

  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForTimeout(1500);
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ url: 'http://localhost/*' }); return chrome.tabs.sendMessage(tab.id, { type: 'toggle-panel' }); });
  await page.waitForTimeout(1200);

  const cdp = await ctx.newCDPSession(page);
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const link = findInTree(root, (n) => n.nodeName === 'A' && (n.attributes ?? []).includes('https://example.com/dr-who'));
  let hovered = false;
  if (link) {
    const { model } = await cdp.send('DOM.getBoxModel', { nodeId: link.nodeId });
    const [x1, y1, , , x3, y3] = model.content;
    await page.mouse.move((x1 + x3) / 2, (y1 + y3) / 2);
    await page.waitForTimeout(700); // tooltip with the link address is now shown
    hovered = true;
  }

  const probes = ['pin 4821', '4821 for bank', 'code 77', 'my doctor', 'dr-who', 'example.com', 'lost secret', '5150'];
  const found = await page.evaluate((probes) => probes.filter((s) => { getSelection().removeAllRanges(); return window.find(s, false, false, true); }), probes);
  const control = await page.evaluate(() => { getSelection().removeAllRanges(); return window.find('quick brown', false, false, true); });

  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const names = nodes.map((n) => `${n.name?.value ?? ''}`).join('\n');
  const readable = ['pin 4821 for bank', 'code 77', 'my doctor', LOST_NOTE].filter((s) => !names.includes(s));

  let opened = null;
  if (link) {
    const popup = ctx.waitForEvent('page', { timeout: 3000 }).catch(() => null);
    await page.mouse.down();
    await page.mouse.up();
    opened = (await popup)?.url() ?? null;
  }

  console.log('page found with window.find:', JSON.stringify(found));
  console.log('control (page text) found:', control);
  console.log('link hovered:', hovered, 'link opened:', opened);
  console.log('missing from accessibility tree:', JSON.stringify(readable));
  const ok = found.length === 0 && control && hovered && opened === 'https://example.com/dr-who' && readable.length === 0;
  console.log(ok ? 'OK' : 'FAIL');
  if (!ok) process.exitCode = 1;
  await ctx.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
