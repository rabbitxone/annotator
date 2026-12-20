import { hostnameOf, isFileUrl, pageName } from './url.js';

export const CITATION_STYLES = ['link', 'apa', 'mla'];
export const normalizeCitationStyle = (style) => (CITATION_STYLES.includes(style) ? style : 'link');

export const SOURCE_LIMITS = { author: 500, site: 300, published: 40, url: 8192 };

const clip = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

const ISO_DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/;

// Keeps only the date part: "2024", "2024-03" or "2024-03-07".
export function normalizePublished(value) {
  const match = ISO_DATE.exec(clip(value, 100));
  if (!match) {
    const ms = Date.parse(clip(value, 100));
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const [, y, m, d] = match;
  if (m && (+m < 1 || +m > 12)) return y;
  if (d && (+d < 1 || +d > 31)) return `${y}-${m}`;
  return [y, m, d].filter(Boolean).join('-');
}

export function sanitizeSource(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  const author = clip(raw.author, SOURCE_LIMITS.author);
  const site = clip(raw.site, SOURCE_LIMITS.site);
  const published = normalizePublished(raw.published);
  const url = clip(raw.url, SOURCE_LIMITS.url);
  if (author) out.author = author;
  if (site) out.site = site;
  if (published) out.published = published;
  if (/^(https?|file):/i.test(url)) out.url = url;
  return Object.keys(out).length ? out : null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MLA_MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];

const parts = (date) => (date ? date.split('-').map(Number) : []);

const localIso = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// "Jan Kowalski, Anna Nowak and Piotr Wiśniewski" -> ["Jan Kowalski", "Anna Nowak", "Piotr Wiśniewski"]
export function splitAuthors(author) {
  if (!author) return [];
  return author
    .replace(/^(by|autor(?:ka)?:?)\s+/i, '')
    .split(/\s*(?:;|,|&|\band\b|\bi\b|\boraz\b)\s*/i)
    .map((name) => name.trim())
    .filter(Boolean);
}

const GROUP_WORDS =
  /(?<!\p{L})(organi[sz]ation|association|institute|university|college|society|foundation|agency|department|ministry|council|committee|cent(er|re)|office|press|news|team|staff|group|company|inc|ltd|llc|editors?|editorial|redakcja|fundacja|instytut|uniwersytet|ministerstwo|stowarzyszenie|urząd|zespół|wydawnictwo)(?!\p{L})/iu;

// Treats two to four capitalised words as a person; anything else (an organisation, a handle) stays as written.
function personName(name) {
  if (/\d|@|\.(com|org|net|pl)\b/i.test(name) || GROUP_WORDS.test(name)) return null;
  const words = name.split(' ');
  if (words.length < 2 || words.length > 4) return null;
  if (!words.every((w) => /^\p{Lu}[\p{L}'’.-]*$/u.test(w))) return null;
  return { given: words.slice(0, -1), family: words[words.length - 1] };
}

const initials = (given) =>
  given
    .map((g) =>
      g
        .split('-')
        .map((p) => `${p.charAt(0)}.`)
        .join('-'),
    )
    .join(' ');

function apaName(name) {
  const person = personName(name);
  return person ? `${person.family}, ${initials(person.given)}` : name;
}

function apaAuthors(names) {
  const list = names.slice(0, 20).map(apaName);
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]}, & ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, & ${list[list.length - 1]}`;
}

function mlaFirstAuthor(name) {
  const person = personName(name);
  return person ? `${person.family}, ${person.given.join(' ')}` : name;
}

function mlaAuthors(names) {
  if (names.length === 1) return mlaFirstAuthor(names[0]);
  if (names.length === 2) return `${mlaFirstAuthor(names[0])}, and ${names[1]}`;
  return `${mlaFirstAuthor(names[0])}, et al.`;
}

function apaDate(published) {
  const [y, m, d] = parts(published);
  if (!y) return 'n.d.';
  if (!m) return String(y);
  return d ? `${y}, ${MONTHS[m - 1]} ${d}` : `${y}, ${MONTHS[m - 1]}`;
}

function mlaDate(date) {
  const [y, m, d] = parts(date);
  if (!y) return '';
  if (!m) return String(y);
  return d ? `${d} ${MLA_MONTHS[m - 1]} ${y}` : `${MLA_MONTHS[m - 1]} ${y}`;
}

const endWith = (text, mark) => (/[.!?]$/.test(text) ? text : text + mark);
const sameName = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();

export function citationFields(annotation, page) {
  const source = annotation?.source ?? {};
  const url = source.url || page.url;
  const site = source.site || (isFileUrl(url) ? '' : hostnameOf(url));
  return {
    authors: splitAuthors(source.author),
    site,
    title: pageName({ title: page.title, url }),
    published: source.published ?? '',
    accessed: localIso(annotation?.createdAt ?? Date.now()),
    url,
  };
}

// A citation as pieces, so Markdown and plain text can share it: { text, italic? } or { url, label }.
export function citationPieces(style, fields) {
  const { authors, site, title, published, accessed, url } = fields;
  if (style === 'apa') {
    const out = [];
    const lead = authors.length ? apaAuthors(authors) : site;
    const date = `(${apaDate(published)}).`;
    if (lead) out.push({ text: `${endWith(lead, '.')} ${date} ` }, { text: endWith(title, '.'), italic: true });
    else out.push({ text: title, italic: true }, { text: ` ${date}` });
    if (site && authors.length && !sameName(site, lead)) out.push({ text: ` ${endWith(site, '.')}` });
    out.push({ text: ' ' }, { url, label: url });
    return out.filter((p) => p.url || p.text);
  }
  if (style === 'mla') {
    const out = [];
    if (authors.length) out.push({ text: `${endWith(mlaAuthors(authors), '.')} ` });
    out.push({ text: `“${endWith(title, '.')}” ` });
    const tail = [];
    if (site && !sameName(site, title)) tail.push({ text: site, italic: true });
    const date = mlaDate(published);
    if (date) tail.push({ text: date });
    tail.push({ url, label: url.replace(/^https?:\/\//, '').replace(/\/$/, '') });
    tail.forEach((piece, i) => {
      if (i) out.push({ text: ', ' });
      out.push(piece);
    });
    out.push({ text: `. Accessed ${mlaDate(accessed)}.` });
    return out;
  }
  return [{ url, label: title }];
}

export function citationText(style, fields) {
  return citationPieces(style, fields)
    .map((p) => (p.url ? p.label : p.text))
    .join('');
}
