import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  citationFields,
  citationOf,
  citationPieces,
  citationText,
  DEFAULT_TEMPLATE,
  formatDate,
  normalizeCitationStyle,
  normalizePublished,
  sanitizeSource,
  splitAuthors,
  unbalancedBrackets,
  unknownFields,
} from '../../src/shared/cite.js';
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

test('the citation setting falls back to defaults', () => {
  assert.deepEqual(citationOf({}), { style: 'link', template: DEFAULT_TEMPLATE, dateFormat: 'iso', authorFormat: 'full', italicTitle: true, locale: 'en' });
  const custom = citationOf({ citationStyle: 'custom', citationTemplate: '{title}\n{url}', citationDate: 'nope', citationAuthor: 'last-first', citationItalic: false }, 'pl');
  assert.deepEqual(custom, { style: 'custom', template: '{title} {url}', dateFormat: 'iso', authorFormat: 'last-first', italicTitle: false, locale: 'pl' });
});

test('dates follow the chosen format, partial dates included', () => {
  assert.equal(formatDate('2024-03-07', 'iso'), '2024-03-07');
  assert.equal(formatDate('2024-03-07', 'numeric'), '07.03.2024');
  assert.equal(formatDate('2024-03', 'numeric'), '03.2024');
  assert.equal(formatDate('2024-03-07', 'long-en'), 'March 7, 2024');
  assert.equal(formatDate('2024-03-07', 'long', 'pl'), '7 marca 2024');
  assert.equal(formatDate('2024-03-07', 'long', 'en-GB'), '7 March 2024');
  assert.equal(formatDate('2024-03', 'long', 'pl'), 'marzec 2024');
  assert.equal(formatDate('2024', 'long', 'pl'), '2024');
  assert.equal(formatDate('', 'long', 'pl'), '');
  assert.equal(formatDate('2024-03-07', 'long', 'xx-invalid-'), '7 March 2024');
});

test('custom templates write authors and dates as configured', () => {
  const source = { author: 'Jan Kowalski, Anna Maria Nowak, World Health Organization', site: 'Blog', published: '2024-03-07' };
  const custom = (options) => citationText('custom', citationFields(annotation(source), page, { template: '{author} | {published} | {accessed}', ...options }));
  assert.equal(custom({}), 'Jan Kowalski, Anna Maria Nowak, World Health Organization | 2024-03-07 | 2026-12-20');
  assert.equal(custom({ authorFormat: 'last-first' }).split(' | ')[0], 'Kowalski, Jan; Nowak, Anna Maria; World Health Organization');
  assert.equal(custom({ authorFormat: 'last-initials' }).split(' | ')[0], 'Kowalski, J.; Nowak, A. M.; World Health Organization');
  assert.equal(custom({ dateFormat: 'long', locale: 'pl' }).split(' | ').slice(1).join(' | '), '7 marca 2024 | 20 grudnia 2026');
  const plain = citationPieces('custom', citationFields(annotation(source), page, { template: '{title}', italicTitle: false }));
  assert.deepEqual(plain, [{ text: 'How Notes Work', italic: undefined }]);
});

test('template problems are found before they are copied', () => {
  assert.deepEqual(unknownFields(DEFAULT_TEMPLATE), []);
  assert.deepEqual(unknownFields('{Author} {autor} {date} {autor}'), ['{autor}', '{date}']);
  assert.equal(unbalancedBrackets(DEFAULT_TEMPLATE), false);
  assert.equal(unbalancedBrackets('[{author}'), true);
  assert.equal(unbalancedBrackets('{author}]'), true);
  assert.equal(unbalancedBrackets('[a [b] c]'), true);
});

test('custom citations link the address to the highlighted text', () => {
  const a = annotation({ author: 'Jan Kowalski' });
  assert.equal(
    quoteSnippet(a, page, { style: 'custom', template: '{author}: {title} <{url}>' }),
    '> some text\n\n— Jan Kowalski: *How Notes Work* \\<[https://example.com/post](https://example.com/post#:~:text=some%20text)\\>\n',
  );
  assert.deepEqual(sanitizeBackupSettings({ citationTemplate: '{title}', citationDate: 'long', citationAuthor: 'last-initials', citationItalic: false }), {
    citationTemplate: '{title}',
    citationDate: 'long',
    citationAuthor: 'last-initials',
    citationItalic: false,
  });
  assert.equal(sanitizeBackupSettings({ citationDate: 'weird', citationAuthor: 1, citationItalic: 'no' }), null);
});
