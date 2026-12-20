import assert from 'node:assert/strict';
import { test } from 'node:test';
import { citationFields, citationOf, citationText, DEFAULT_TEMPLATE, normalizeCitationStyle, normalizePublished, sanitizeSource, splitAuthors } from '../../src/shared/cite.js';
import { parseBackup, quoteSnippet, sanitizeBackupSettings } from '../../src/shared/exchange.js';

const createdAt = Date.UTC(2026, 11, 20, 12);
const page = { url: 'https://example.com/post', title: 'How Notes Work' };
const annotation = (source, extra = {}) => ({
  id: '1',
  color: 'yellow',
  note: '',
  quote: { exact: 'some text', prefix: '', suffix: '' },
  createdAt,
  updatedAt: createdAt,
  ...(source ? { source } : {}),
  ...extra,
});
const cite = (style, source) => citationText(style, citationFields(annotation(source), page));

test('published dates keep only the date part', () => {
  assert.equal(normalizePublished('2024-03-07T10:00:00+01:00'), '2024-03-07');
  assert.equal(normalizePublished('2024-03'), '2024-03');
  assert.equal(normalizePublished('2024'), '2024');
  assert.equal(normalizePublished('2024-13-01'), '2024');
  assert.equal(normalizePublished('March 7, 2024 12:00 UTC'), '2024-03-07');
  assert.equal(normalizePublished('soon'), '');
  assert.equal(normalizePublished(42), '');
});

test('sources are cleaned and empty ones dropped', () => {
  assert.equal(sanitizeSource(null), null);
  assert.equal(sanitizeSource({ author: '  ', url: 'javascript:alert(1)' }), null);
  assert.deepEqual(sanitizeSource({ author: ' Jan  Kowalski ', site: 'Blog', published: '2024-03-07T00:00', url: 'https://a.com/' }), {
    author: 'Jan Kowalski',
    site: 'Blog',
    published: '2024-03-07',
    url: 'https://a.com/',
  });
  assert.equal(sanitizeSource({ author: 'x'.repeat(900) }).author.length, 500);
});

test('authors split on commas, "and", "&" and Polish "i"', () => {
  assert.deepEqual(splitAuthors('By Jan Kowalski and Anna Nowak'), ['Jan Kowalski', 'Anna Nowak']);
  assert.deepEqual(splitAuthors('Jan Kowalski, Anna Nowak & Piotr Wiśniewski'), ['Jan Kowalski', 'Anna Nowak', 'Piotr Wiśniewski']);
  assert.deepEqual(splitAuthors('Jan Kowalski i Anna Nowak'), ['Jan Kowalski', 'Anna Nowak']);
  assert.deepEqual(splitAuthors(''), []);
});

test('link style is the page title linked', () => {
  assert.equal(cite('link', { author: 'Jan Kowalski' }), 'How Notes Work');
  assert.equal(normalizeCitationStyle('chicago'), 'link');
});

test('APA cites author, date, title, site and address', () => {
  const source = { author: 'Jan Kowalski', site: 'Example Blog', published: '2024-03-07' };
  assert.equal(cite('apa', source), 'Kowalski, J. (2024, March 7). How Notes Work. Example Blog. https://example.com/post');
  assert.equal(
    cite('apa', { ...source, author: 'Jan Kowalski, Anna Maria Nowak' }),
    'Kowalski, J., & Nowak, A. M. (2024, March 7). How Notes Work. Example Blog. https://example.com/post',
  );
  assert.equal(cite('apa', { site: 'Example Blog' }), 'Example Blog. (n.d.). How Notes Work. https://example.com/post');
  assert.equal(cite('apa', { author: 'World Health Organization', site: 'World Health Organization', published: '2020' }), 'World Health Organization. (2020). How Notes Work. https://example.com/post');
});

test('MLA cites author, title, site, date, address and access date', () => {
  const source = { author: 'Jan Kowalski', site: 'Example Blog', published: '2024-09-07' };
  assert.equal(cite('mla', source), 'Kowalski, Jan. “How Notes Work.” Example Blog, 7 Sept. 2024, example.com/post. Accessed 20 Dec. 2026.');
  assert.equal(
    cite('mla', { ...source, author: 'Jan Kowalski, Anna Nowak, Piotr Wiśniewski' }),
    'Kowalski, Jan, et al. “How Notes Work.” Example Blog, 7 Sept. 2024, example.com/post. Accessed 20 Dec. 2026.',
  );
  assert.equal(cite('mla', null), '“How Notes Work.” example.com, example.com/post. Accessed 20 Dec. 2026.');
});

test('copied quotes carry the note and the chosen citation, linked to the text', () => {
  const a = annotation({ author: 'Jan Kowalski', site: 'Example Blog', published: '2024-03-07' }, { note: 'Worth *reading*' });
  assert.equal(quoteSnippet(a, page), '> some text\n\nWorth *reading*\n\n— [How Notes Work](https://example.com/post#:~:text=some%20text)\n');
  assert.equal(
    quoteSnippet(a, page, 'apa'),
    '> some text\n\nWorth *reading*\n\n— Kowalski, J. (2024, March 7). *How Notes Work.* Example Blog. [https://example.com/post](https://example.com/post#:~:text=some%20text)\n',
  );
  assert.equal(
    quoteSnippet(a, page, 'mla'),
    '> some text\n\nWorth *reading*\n\n— Kowalski, Jan. “How Notes Work.” *Example Blog*, 7 Mar. 2024, [example.com/post](https://example.com/post#:~:text=some%20text). Accessed 20 Dec. 2026.\n',
  );
});

test('sources and the citation style survive a backup round trip', () => {
  const source = { author: 'Jan Kowalski', site: 'Blog', published: '2024-03-07', url: page.url };
  const backup = JSON.stringify({ format: 'annotator-backup', version: 1, pages: [{ ...page, updatedAt: createdAt, annotations: [annotation(source)] }], settings: { citationStyle: 'mla' } });
  const { pages, settings } = parseBackup(backup, createdAt);
  assert.deepEqual(pages[0].annotations[0].source, source);
  assert.equal(settings.citationStyle, 'mla');
  assert.equal(sanitizeBackupSettings({ citationStyle: 'harvard' }), null);
});

test('custom templates fill fields and drop [optional] parts that are empty', () => {
  const custom = (template, source) => citationText('custom', citationFields(annotation(source), page, template));
  const source = { author: 'Jan Kowalski', site: 'Example Blog', published: '2024-03-07' };
  assert.equal(custom(DEFAULT_TEMPLATE, source), 'Jan Kowalski, How Notes Work, Example Blog (2024-03-07). https://example.com/post');
  assert.equal(custom(DEFAULT_TEMPLATE, null), 'How Notes Work, example.com. https://example.com/post');
  assert.equal(custom('{title} — {accessed} {unknown}', null), 'How Notes Work — 2026-12-20 {unknown}');
  assert.equal(custom('[by {author}] {title}', { site: 'X' }), ' How Notes Work');
});

test('the citation setting falls back to the default template', () => {
  assert.deepEqual(citationOf({}), { style: 'link', template: DEFAULT_TEMPLATE });
  assert.deepEqual(citationOf({ citationStyle: 'custom', citationTemplate: '{title}\n{url}' }), { style: 'custom', template: '{title} {url}' });
});

test('custom citations link the address to the highlighted text', () => {
  const a = annotation({ author: 'Jan Kowalski' });
  assert.equal(
    quoteSnippet(a, page, { style: 'custom', template: '{author}: {title} <{url}>' }),
    '> some text\n\n— Jan Kowalski: *How Notes Work* \\<[https://example.com/post](https://example.com/post#:~:text=some%20text)\\>\n',
  );
  assert.equal(sanitizeBackupSettings({ citationTemplate: '{title}' }).citationTemplate, '{title}');
});
