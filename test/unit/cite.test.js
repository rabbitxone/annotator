import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  citationFields,
  citationOf,
  citationPieces,
  citationText,
  DEFAULT_TEMPLATE,
  AUTHOR_FORMATS,
  formatDate,
  insertTemplatePart,
  normalizeCitationStyle,
  normalizePublished,
  sanitizeSource,
  splitAuthors,
  moveTemplatePart,
  partsTemplate,
  templateParts,
} from '../../src/shared/cite.js';
import { clipboardSnippet, parseBackup, sanitizeBackupSettings } from '../../src/shared/exchange.js';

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
    authors: ['Jan Kowalski'],
    site: 'Blog',
    published: '2024-03-07',
    url: 'https://a.com/',
  });
  assert.equal(sanitizeSource({ authors: ['x'.repeat(900)] }).authors[0].length, 200);
  const many = sanitizeSource({ authors: Array.from({ length: 300 }, (_, i) => `Author ${i}`) }).authors;
  assert.equal(many.length, 100);
  assert.equal(many.at(-1), 'Author 299');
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
  assert.equal(cite('apa', { site: 'Example Blog' }), 'How Notes Work. (n.d.). Example Blog. https://example.com/post');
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

test('the note is copied only when asked for', () => {
  const a = annotation({}, { note: 'private' });
  assert.equal(clipboardSnippet(a, page).text, `“some text”\n\n— How Notes Work\n${page.url}`);
  assert.equal(clipboardSnippet(a, page, {}, { includeNote: true }).text, `“some text”\n\n— How Notes Work\n${page.url}\n\nNote: private`);
  assert.equal(clipboardSnippet(a, page, {}, { part: 'quote' }).text, 'some text');
  assert.equal(clipboardSnippet(a, page, {}, { part: 'source', includeNote: true }).text, `How Notes Work\n${page.url}`);
  assert.match(clipboardSnippet(a, page).html, /href="https:\/\/example\.com\/post#:~:text=some%20text"/);
});

test('a bibliography style is copied formatted, with the plain address', () => {
  const a = annotation({ author: 'Jan Kowalski', site: 'Example Blog', published: '2024-03-07' });
  const { text, html } = clipboardSnippet(a, page, { style: 'apa' }, { part: 'source' });
  assert.equal(text, 'Kowalski, J. (2024, March 7). How Notes Work. Example Blog. https://example.com/post');
  assert.equal(
    html,
    '<p>Kowalski, J. (2024, March 7). <i>How Notes Work.</i> Example Blog. <a href="https://example.com/post">https://example.com/post</a></p>',
  );
});

test('page text cannot add markup to the formatted copy', () => {
  const a = annotation({}, { quote: { exact: '<img src=x>\n"q"' } });
  assert.ok(clipboardSnippet(a, page, {}, { part: 'quote' }).html === '<p>&lt;img src=x&gt;<br>&quot;q&quot;</p>');
});

test('sources and the citation style survive a backup round trip', () => {
  const source = { authors: ['Kowalski, Jan', 'Anna Nowak'], site: 'Blog', published: '2024-03-07', url: page.url };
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
  assert.equal(custom('[by {author}] {title}', { site: 'X' }), 'How Notes Work');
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

test('the card editor keeps what a template renders', () => {
  const rebuilt = partsTemplate(templateParts(DEFAULT_TEMPLATE));
  for (const source of [null, { author: 'Jan Kowalski', site: 'Blog', published: '2024-03-07' }]) {
    const fields = citationFields(annotation(source), page);
    assert.equal(citationText('custom', { ...fields, template: rebuilt }), citationText('custom', { ...fields, template: DEFAULT_TEMPLATE }));
  }
  assert.equal(partsTemplate(templateParts(rebuilt)), rebuilt);
});

test('moving a field keeps the punctuation between positions', () => {
  const parts = templateParts(DEFAULT_TEMPLATE);
  moveTemplatePart(parts, 2, 0);
  const render = (source) => citationText('custom', { ...citationFields(annotation(source), page), template: partsTemplate(parts) });
  assert.equal(
    render({ author: 'Jan Kowalski', site: 'Blog', published: '2024' }),
    'Blog, Jan Kowalski, How Notes Work (2024). https://example.com/post',
  );
  assert.equal(render({ site: 'Blog' }), 'Blog, How Notes Work. https://example.com/post');
  moveTemplatePart(parts, 0, 2);
  assert.equal(partsTemplate(parts), partsTemplate(templateParts(DEFAULT_TEMPLATE)));
});

test('a field dropped in leaves the punctuation around the others alone', () => {
  const at = (index) => {
    const parts = templateParts(DEFAULT_TEMPLATE);
    insertTemplatePart(parts, { field: 'accessed', before: ', ', after: '' }, index);
    return partsTemplate(parts);
  };
  const rebuilt = partsTemplate(templateParts(DEFAULT_TEMPLATE));
  assert.equal(at(0), `[{accessed}, ]${rebuilt}`);
  assert.equal(at(5), `${rebuilt}[, {accessed}]`);
});

test('text around fields is kept, and unknown fields become plain text', () => {
  assert.deepEqual(templateParts('Source: {autor} {title} <{url}> end'), [
    { field: 'title', before: 'Source: autor ', after: '' },
    { field: 'url', before: ' <', after: '> end' },
  ]);
  assert.deepEqual(templateParts('[{author}, {site}. ]'), [
    { field: 'author', before: '', after: '' },
    { field: 'site', before: ', ', after: '. ' },
  ]);
});

test('custom citations follow the template and survive a backup', () => {
  const a = annotation({ author: 'Jan Kowalski' });
  assert.equal(
    clipboardSnippet(a, page, { style: 'custom', template: '{author}: {title} <{url}>' }, { part: 'source' }).text,
    'Jan Kowalski: How Notes Work <https://example.com/post>',
  );
  assert.deepEqual(sanitizeBackupSettings({ citationTemplate: '{title}', citationDate: 'long', citationAuthor: 'last-initials', citationItalic: false }), {
    citationTemplate: '{title}',
    citationDate: 'long',
    citationAuthor: 'last-initials',
    citationItalic: false,
  });
  assert.equal(sanitizeBackupSettings({ citationDate: 'weird', citationAuthor: 1, citationItalic: 'no' }), null);
});

test('dates keep the day the page wrote, in any time zone', () => {
  const before = process.env.TZ;
  try {
    for (const tz of ['Europe/Warsaw', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = tz;
      for (const written of ['2024/03/07', '2024/3/7', '20240307', '7.03.2024', 'March 7, 2024', '7 Mar 2024', 'Mar 7, 2024 at 11:30 PM', 'Thu, 07 Mar 2024 23:30:00 GMT', '2024-03-07T00:30:00+01:00']) {
        assert.equal(normalizePublished(written), '2024-03-07', `${written} in ${tz}`);
      }
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
  assert.equal(normalizePublished('03/07/2024'), '2024');
  assert.equal(normalizePublished('03/27/2024'), '2024-03-27');
  assert.equal(normalizePublished('2024-02-31'), '2024-02');
  assert.equal(normalizePublished('1709800000'), '');
  assert.equal(normalizePublished('Issue 5'), '');
});

test('names are read in either order, with initials and particles', () => {
  assert.deepEqual(splitAuthors('Jan I. Kowalski'), ['Jan I. Kowalski']);
  assert.deepEqual(splitAuthors('Jan Kowalski, Anna Nowak, and Piotr Lis'), ['Jan Kowalski', 'Anna Nowak', 'Piotr Lis']);
  assert.deepEqual(splitAuthors('Kowalski, Jan; Nowak, Anna'), ['Kowalski, Jan', 'Nowak, Anna']);
  const lead = (style, ...authors) => cite(style, { authors, published: '2024' }).split(style === 'apa' ? ' (' : ' “')[0];
  assert.equal(lead('apa', 'Kowalski, Jan', 'Nowak, Anna'), 'Kowalski, J., & Nowak, A.');
  assert.equal(lead('mla', 'Kowalski, Jan', 'Nowak, Anna'), 'Kowalski, Jan, and Anna Nowak.');
  assert.equal(lead('apa', 'García Márquez, Gabriel'), 'García Márquez, G.');
  assert.equal(lead('apa', 'Jan I. Kowalski'), 'Kowalski, J. I.');
  assert.equal(lead('apa', 'J.K. Rowling'), 'Rowling, J. K.');
  assert.equal(lead('apa', 'Ludwig van Beethoven'), 'van Beethoven, L.');
  assert.equal(lead('apa', 'Bank of America'), 'Bank of America.');
  const crowd = Array.from({ length: 25 }, (_, i) => `Jan ${String.fromCharCode(65 + i)}owak`);
  assert.match(lead('apa', ...crowd), /Sowak, J\., \. \. \. Yowak, J\.$/);
  assert.equal(citationText('custom', citationFields(annotation({ authors: ['Kowalski, Jan'] }), page, '{author}')), 'Jan Kowalski');
});

test('the site is not repeated after the title, except in the plain link', () => {
  const titled = { ...page, title: 'Notes - How They Work | Example Blog' };
  const text = (style) => citationText(style, citationFields(annotation({ site: 'Example Blog', published: '2024' }), titled));
  assert.equal(text('apa'), 'Notes - How They Work. (2024). Example Blog. https://example.com/post');
  assert.equal(text('link'), titled.title);
});

test('only the template loses its leading punctuation, not the title', () => {
  const custom = (template, title) => citationText('custom', citationFields(annotation(null), { ...page, title }, template));
  assert.equal(custom('{title}, {site}', '.NET basics'), '.NET basics, example.com');
  assert.equal(custom('[{author}][, {title}]', '.NET basics'), '.NET basics');
});

test('suffixes stay after the name, degrees and titles are dropped', () => {
  const names = (author) => sanitizeSource({ author }).authors;
  assert.deepEqual(names('John Smith, Jr.'), ['John Smith Jr.']);
  assert.deepEqual(names('Jan Kowalski, PhD and Anna Nowak, MD'), ['Jan Kowalski', 'Anna Nowak']);
  assert.deepEqual(names('dr hab. inż. Jan Kowalski'), ['Jan Kowalski']);
  assert.deepEqual(names('Dr. Dre'), ['Dr. Dre']);
  assert.equal(cite('apa', { authors: ['John Smith Jr.'] }).split(' (')[0], 'Smith, J., Jr.');
  assert.equal(cite('mla', { authors: ['Smith, John, III'] }).split(' “')[0], 'Smith, John, III.');
});

test('publications and organisations are not turned round', () => {
  for (const name of ['The Guardian', 'Gazeta Wyborcza', 'BBC News']) {
    assert.equal(cite('apa', { authors: [name] }).split(' (')[0], `${name}.`);
  }
  assert.equal(cite('apa', sanitizeSource({ authors: ['Spider Web'], groups: ['Spider Web'] })).split(' (')[0], 'Spider Web.');
  assert.equal(cite('mla', { authors: ['BBC News'], site: 'BBC News' }), '“How Notes Work.” BBC News, example.com/post. Accessed 20 Dec. 2026.');
});

test('quotation marks in an MLA title become single ones', () => {
  const mla = (title) => citationText('mla', citationFields(annotation(null), { ...page, title }));
  assert.match(mla('The "Best" Notes?'), /^“The 'Best' Notes\?” /);
  assert.match(mla('On „Notes”'), /^“On ‘Notes\.’” /);
  assert.match(mla('A 5" disk'), /^“A 5" disk\.” /);
});

test('a page without a title is not named twice', () => {
  const bare = { url: 'https://example.com/', title: '' };
  const text = (style) => citationText(style, citationFields(annotation(null), bare));
  assert.equal(text('apa'), 'example.com. (n.d.). https://example.com/');
  assert.equal(text('custom'), 'example.com. https://example.com/');
});

test('a company or foundation with "and" in its name is one author', () => {
  for (const name of ['Johnson & Johnson', 'Bill and Melinda Gates Foundation']) assert.deepEqual(splitAuthors(name), [name]);
  assert.deepEqual(splitAuthors('Google, Inc.'), ['Google Inc.']);
  assert.deepEqual(splitAuthors('Jan Kowalski & Anna Nowak'), ['Jan Kowalski', 'Anna Nowak']);
});

test('no full stop is added after a title that already ends', () => {
  const apa = (title) => citationText('apa', citationFields(annotation(null), { ...page, title }));
  assert.match(apa('He asked "why?"'), /^He asked "why\?" \(n\.d\.\)/);
  assert.match(apa('Wait…'), /^Wait… \(n\.d\.\)/);
});

test('decomposed letters read as names, and years before 1000 are not guessed', () => {
  assert.equal(cite('apa', sanitizeSource({ author: 'Łukasz Źródło'.normalize('NFD') })).split(' (')[0], 'Źródło, Ł.');
  assert.equal(normalizePublished('-0400'), '');
});

test('the other date formats, a year on its own included', () => {
  const all = (date) => ['slash', 'us', 'long-gb', 'medium', 'month-year', 'year'].map((format) => formatDate(date, format, 'pl'));
  assert.deepEqual(all('2024-03-07'), ['07/03/2024', '03/07/2024', '7 March 2024', '7 mar 2024', 'marzec 2024', '2024']);
  assert.deepEqual(all('2024-03'), ['03/2024', '03/2024', 'March 2024', 'mar 2024', 'marzec 2024', '2024']);
  assert.deepEqual(all('2024'), ['2024', '2024', '2024', '2024', '2024', '2024']);
});

test('every author format, with a suffix and an organisation', () => {
  const written = (authorFormat) =>
    citationText('custom', citationFields(annotation({ authors: ['John Adam Smith Jr.', 'BBC News'] }), page, { template: '{author}', authorFormat }));
  assert.deepEqual(Object.fromEntries(AUTHOR_FORMATS.map((format) => [format, written(format)])), {
    full: 'John Adam Smith Jr., BBC News',
    'initials-last': 'J. A. Smith Jr., BBC News',
    'last-first': 'Smith, John Adam, Jr.; BBC News',
    'last-initials': 'Smith, J. A., Jr.; BBC News',
    'caps-first': 'SMITH, John Adam, Jr.; BBC News',
    'last-given': 'Smith John Adam Jr., BBC News',
    'last-short': 'Smith J. A. Jr., BBC News',
    last: 'Smith, BBC News',
  });
});
