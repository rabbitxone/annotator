import { hostnameOf, isFileUrl, pageName } from './url.js';

export const CITATION_STYLES = ['link', 'apa', 'mla', 'custom'];
export const normalizeCitationStyle = (style) => (CITATION_STYLES.includes(style) ? style : 'link');

export const TEMPLATE_MAX = 1000;
export const DEFAULT_TEMPLATE = '[{author}, ]{title}[, {site}][ ({published})]. {url}';
export const TEMPLATE_FIELDS = ['author', 'title', 'site', 'published', 'accessed', 'url'];
export const normalizeTemplate = (template) =>
  typeof template === 'string' && template.trim() ? template.replace(/[\r\n]+/g, ' ').slice(0, TEMPLATE_MAX) : DEFAULT_TEMPLATE;

export const DATE_FORMATS = ['iso', 'numeric', 'slash', 'us', 'long', 'long-en', 'long-gb', 'medium', 'month-year', 'year'];
export const AUTHOR_FORMATS = ['full', 'initials-last', 'last-first', 'last-initials', 'caps-first', 'last-given', 'last-short', 'last'];
const pick = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);

export const citationOf = (settings, locale = 'en') => ({
  style: normalizeCitationStyle(settings?.citationStyle),
  template: normalizeTemplate(settings?.citationTemplate),
  dateFormat: pick(settings?.citationDate, DATE_FORMATS),
  authorFormat: pick(settings?.citationAuthor, AUTHOR_FORMATS),
  italicTitle: settings?.citationItalic !== false,
  locale,
});

export function templateParts(template) {
  const parts = [];
  let pending = '';
  for (const chunk of String(template ?? '').split(/(\[[^\[\]]*\])/)) {
    const optional = chunk.startsWith('[') && chunk.endsWith(']');
    const pieces = (optional ? chunk.slice(1, -1) : chunk).split(/\{(\w+)\}/);
    let text = pieces[0];
    let added = null;
    for (let i = 1; i < pieces.length; i += 2) {
      const name = pieces[i].toLowerCase();
      if (!TEMPLATE_FIELDS.includes(name)) {
        text += pieces[i] + pieces[i + 1];
        continue;
      }
      added = { field: name, before: cleanText(pending + text), after: '' };
      parts.push(added);
      pending = '';
      text = pieces[i + 1];
    }
    if (added && optional) added.after = cleanText(text);
    else pending += text;
  }
  if (pending && parts.length) parts[parts.length - 1].after = cleanText(parts[parts.length - 1].after + pending);
  return parts;
}

const LEADING_MARKS = /^[\s,.;:|/\u2013\u2014-]*/;
const TRAILING_MARKS = /[\s,.;:|/\u2013\u2014-]*$/;

export function moveTemplatePart(parts, from, to) {
  const cut = parts.map(({ before, after }) => ({ lead: LEADING_MARKS.exec(before)[0], trail: TRAILING_MARKS.exec(after)[0] }));
  const gaps = cut.slice(1).map((next, i) => cut[i].trail + next.lead);
  parts.forEach((part, i) => {
    part.before = part.before.slice(cut[i].lead.length);
    part.after = part.after.slice(0, part.after.length - cut[i].trail.length);
  });
  const [moved] = parts.splice(from, 1);
  parts.splice(to, 0, moved);
  parts[0].before = cut[0].lead + parts[0].before;
  parts[parts.length - 1].after += cut[cut.length - 1].trail;
  const title = parts.findIndex((part) => part.field === 'title');
  gaps.forEach((gap, i) => {
    if (title < 0 || i < title) parts[i].after += gap;
    else parts[i + 1].before = gap + parts[i + 1].before;
  });
}

export function insertTemplatePart(parts, part, index) {
  const lead = LEADING_MARKS.exec(part.before)[0];
  const trail = TRAILING_MARKS.exec(part.after)[0];
  const mark = lead || trail || ', ';
  const before = part.before.slice(lead.length);
  const after = part.after.slice(0, part.after.length - trail.length);
  const title = parts.findIndex((p) => p.field === 'title');
  const ahead = title >= 0 && index <= title;
  part.before = ahead || index === 0 ? before : mark + before;
  part.after = ahead ? after + mark : after;
  parts.splice(index, 0, part);
}

export const cleanText = (text) => text.replace(/[[\]{}]/g, '');

export const partsTemplate = (parts) =>
  parts.map(({ field, before, after }) => (before || after ? `[${before}{${field}}${after}]` : `{${field}}`)).join('');

export const SOURCE_LIMITS = { authors: 100, author: 200, authorText: 20000, site: 300, url: 8192 };

const clip = (value, max) => (typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, max) : '');

const pad = (n) => String(n).padStart(2, '0');

function isoDate(y, m, d) {
  if (!m || +m < 1 || +m > 12) return String(y);
  const days = new Date(Date.UTC(+y, +m, 0)).getUTCDate();
  return !d || +d < 1 || +d > days ? `${y}-${pad(+m)}` : `${y}-${pad(+m)}-${pad(+d)}`;
}

export function normalizePublished(value) {
  const text = clip(value, 100);
  const compact = /^(\d{4})(\d{2})(\d{2})(?:T|$)/.exec(text);
  if (compact) return isoDate(...compact.slice(1));
  const yearFirst = /^(\d{4})(?:([-/.])(\d{1,2})(?:\2(\d{1,2}))?)?(?!\d)/.exec(text);
  if (yearFirst) return isoDate(yearFirst[1], yearFirst[3], yearFirst[4]);
  const yearLast = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})(?!\d)/.exec(text);
  if (yearLast) {
    const [, a, mark, b, y] = yearLast;
    if (mark === '.' || +a > 12 || a === b) return isoDate(y, b, a);
    return +b > 12 ? isoDate(y, a, b) : y;
  }
  const day = text.replace(/(?:\bat\b)?[\sT,]*\b\d{1,2}:\d{2}.*$/i, '');
  if (!/\b[12]\d{3}\b/.test(day)) return '';
  const date = new Date(day);
  return Number.isFinite(date.getTime()) ? isoDate(date.getFullYear(), date.getMonth() + 1, date.getDate()) : '';
}

export function sanitizeSource(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  const names = Array.isArray(raw.authors) ? raw.authors : splitAuthors(clip(raw.author, SOURCE_LIMITS.authorText));
  let authors = [...new Set(names.map((name) => withoutHonorifics(clip(name, SOURCE_LIMITS.author))).filter(Boolean))];
  if (authors.length > SOURCE_LIMITS.authors) authors = [...authors.slice(0, SOURCE_LIMITS.authors - 1), authors.at(-1)];
  const site = clip(raw.site, SOURCE_LIMITS.site);
  const published = normalizePublished(raw.published);
  const url = clip(raw.url, SOURCE_LIMITS.url);
  if (authors.length) out.authors = authors;
  const groups = Array.isArray(raw.groups) ? raw.groups.map((name) => clip(name, SOURCE_LIMITS.author)) : [];
  const listed = authors.filter((name) => groups.includes(name));
  if (listed.length) out.groups = listed;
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

export function splitAuthors(author) {
  author = clip(author, SOURCE_LIMITS.authorText);
  if (!author) return [];
  const separator = author.includes(';') ? /\s*;\s*/ : /\s*[,&]\s*(?:(?:[Aa]nd|i|oraz)\s+)?|\s+(?:[Aa]nd|AND|i|oraz)\s+/;
  const text = withoutDegrees(author)
    .replace(/^(by|autor(?:ka|zy)?:?)\s+/i, '')
    .replace(SUFFIX_COMMA, ' ')
    .replace(COMPANY_COMMA, ' ');
  if (isFamilyFirst(text)) return [text.trim()];
  const joined = text.split(CONJUNCTION);
  if (joined.length === 2 && !/[,;]/.test(text) && joined.some((side) => !side.trim().includes(' '))) return [text.trim()];
  return text
    .split(separator)
    .map((name) => name.trim())
    .filter(Boolean);
}

const CONJUNCTION = /\s+(?:&|[Aa]nd|AND|i|oraz)\s+/;
const COMPANY_COMMA = /,\s*(?=(?:Inc|LLC|Ltd)(?![\p{L}\d]))/gu;
const DEGREES = /,\s*(?:Ph\.?\s?D|M\.?D|M\.?Sc|B\.?Sc|MBA|MA|BA|DPhil|Esq)\.?(?=\s*(?:$|[,;&]|(?:and|i|oraz)\s))|\s+Ph\.?D\.?(?=\s*(?:$|[,;&]))/g;
const withoutDegrees = (text) => text.replace(DEGREES, '');

const TITLES = /^(?:(?:prof|dr|hab|inż|mgr|lek|red|ks)(?:\.\s*|\s+))+/iu;

function withoutHonorifics(name) {
  const bare = withoutDegrees(name);
  const rest = bare.replace(TITLES, '');
  return rest.includes(' ') ? rest : bare;
}

const SUFFIX = 'Jr\\.?|Sr\\.?|II|III|IV';
const SUFFIX_COMMA = new RegExp(`,\\s*(?=(?:${SUFFIX})(?![\\p{L}\\d]))`, 'gu');
const SUFFIX_END = new RegExp(`^(.*?\\S),?\\s+(${SUFFIX})$`, 'u');

const GROUP_WORDS =
  /(?<!\p{L})(organi[sz]ation|association|institute|university|college|society|foundation|agency|department|ministry|council|committee|cent(er|re)|office|press|news|team|staff|group|company|inc|ltd|llc|editors?|editorial|times|daily|weekly|magazine|journal|media|blog|online|gazeta|dziennik|tygodnik|magazyn|portal|serwis|redakcja|fundacja|instytut|uniwersytet|ministerstwo|stowarzyszenie|urząd|zespół|wydawnictwo)(?!\p{L})/iu;

const PARTICLES = new Set(['van', 'von', 'de', 'del', 'della', 'di', 'da', 'dos', 'ter', 'ten']);
const isGivenOrFamily = (word) => /^\p{Lu}[\p{L}'’.-]*$/u.test(word);
const isLowercase = (word) => /^\p{Ll}+$/u.test(word);

function personName(written) {
  if (/\d|@|\.(com|org|net|pl)\b/i.test(written) || /^the\s/i.test(written) || GROUP_WORDS.test(written)) return null;
  const [, name = written, suffix = ''] = SUFFIX_END.exec(written) ?? [];
  const spaced = name.replace(/\.(?=\p{L})/gu, '. ');
  const sides = spaced.split(/\s*,\s*/);
  if (sides.length === 2) {
    const [family, given] = sides.map((side) => side.split(' ').filter(Boolean));
    if (!family.length || !given.length || family.length > 4 || given.length > 4) return null;
    if (!given.every(isGivenOrFamily) || !family.some(isGivenOrFamily)) return null;
    if (!family.every((w) => isGivenOrFamily(w) || isLowercase(w))) return null;
    return { given, family: family.join(' '), suffix };
  }
  const words = spaced.split(' ');
  if (sides.length > 2 || words.length < 2 || words.length > 5) return null;
  const particle = words.findIndex((w, i) => i > 0 && PARTICLES.has(w));
  const start = particle > 0 ? particle : words.length - 1;
  const given = words.slice(0, start);
  const family = words.slice(start);
  if (!given.every(isGivenOrFamily) || !isGivenOrFamily(family.at(-1)) || !family.every((w) => isGivenOrFamily(w) || isLowercase(w))) return null;
  return { given, family: family.join(' '), suffix };
}

const GIVEN_NAME = /^\p{Lu}\p{Ll}[\p{L}'’-]*$/u;
const INITIAL = /^\p{Lu}\.?(?:-\p{Lu}\.?)?$/u;

function isFamilyFirst(text) {
  const person = text.includes(',') && personName(text.trim());
  if (!person) return false;
  const [family, ...more] = person.family.split(' ');
  const [given, ...rest] = person.given;
  if (more.length && !PARTICLES.has(family.toLowerCase())) return false;
  return (GIVEN_NAME.test(given) || INITIAL.test(given)) && rest.every((word) => INITIAL.test(word));
}

const suffixed = (text, suffix) => (suffix ? `${text}, ${suffix}` : text);

function naturalName(name) {
  const person = name.includes(',') && personName(name);
  return person ? [...person.given, person.family, person.suffix].filter(Boolean).join(' ') : name;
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

function apaName(name, person) {
  return person ? suffixed(`${person.family}, ${initials(person.given)}`, person.suffix) : name;
}

function apaAuthors(names, personOf) {
  const list = names.map((name) => apaName(name, personOf(name)));
  if (list.length > 20) return `${list.slice(0, 19).join(', ')}, . . . ${list.at(-1)}`;
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]}, & ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, & ${list[list.length - 1]}`;
}

function mlaFirstAuthor(name, person) {
  return person ? suffixed(`${person.family}, ${person.given.join(' ')}`, person.suffix) : name;
}

function mlaAuthors(names, personOf) {
  const first = mlaFirstAuthor(names[0], personOf(names[0]));
  if (names.length === 1) return first;
  if (names.length === 2) return `${first}, and ${personOf(names[1]) ? naturalName(names[1]) : names[1]}`;
  return `${first}, et al.`;
}

function mlaTitle(title) {
  const inner = title.replace(/"([^"]*)"/g, "'$1'").replace(/[“„]([^“”„]*)[”“]/g, '‘$1’');
  const closing = inner !== title && /^(.*)(['’])$/.exec(inner);
  return closing ? `${endWith(closing[1], '.')}${closing[2]}` : endWith(inner, '.');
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

function intlDate(locale, y, m, d, month = 'long') {
  const options = d ? { year: 'numeric', month, day: 'numeric' } : { year: 'numeric', month };
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d || 1));
  } catch {
    return d ? `${d} ${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${y}`;
  }
}

const numbers = (mark, ...values) => values.filter(Boolean).map(pad).join(mark);

export function formatDate(date, format = 'iso', locale = 'en') {
  const [y, m, d] = parts(date);
  if (!y) return '';
  if (format === 'year') return String(y);
  if (!m || format === 'iso') return date;
  if (format === 'numeric') return numbers('.', d, m, y);
  if (format === 'slash') return numbers('/', d, m, y);
  if (format === 'us') return numbers('/', m, d, y);
  if (format === 'long-en') return d ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${y}`;
  if (format === 'long-gb') return d ? `${d} ${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${y}`;
  if (format === 'month-year') return intlDate(locale, y, m);
  return intlDate(locale, y, m, d, format === 'medium' ? 'short' : 'long');
}

export function formatPerson({ given, family, suffix }, format) {
  const short = () => initials(given);
  const tail = (text) => (suffix ? `${text} ${suffix}` : text);
  switch (format) {
    case 'initials-last':
      return tail(`${short()} ${family}`);
    case 'last-first':
      return suffixed(`${family}, ${given.join(' ')}`, suffix);
    case 'last-initials':
      return suffixed(`${family}, ${short()}`, suffix);
    case 'caps-first':
      return suffixed(`${family.toLocaleUpperCase()}, ${given.join(' ')}`, suffix);
    case 'last-given':
      return tail(`${family} ${given.join(' ')}`);
    case 'last-short':
      return tail(`${family} ${short()}`);
    case 'last':
      return family;
    default:
      return tail(`${given.join(' ')} ${family}`);
  }
}

const COMMA_FORMATS = ['last-first', 'last-initials', 'caps-first'];

function formatAuthors(names, format, personOf) {
  const written = names.map((name) => {
    const person = personOf(name);
    if (!person) return name;
    return format === 'full' ? naturalName(name) : formatPerson(person, format);
  });
  return written.join(COMMA_FORMATS.includes(format) ? '; ' : ', ');
}

const endWith = (text, mark) => (/[.!?…]["'”’]*$/.test(text) ? text : text + mark);
const sameName = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();

function withoutSite(title, site) {
  const match = /^(.*\S)\s+[|\u2013\u2014\u00b7\u2022:-]\s+(.+)$/.exec(title);
  return match && sameName(match[2].trim(), site) ? match[1] : title;
}

const personIn = (groups) => (name) => (groups?.includes(name) ? null : personName(name));

export function citationFields(annotation, page, options = {}) {
  const source = annotation?.source ?? {};
  const url = source.url || page.url;
  const authors = Array.isArray(source.authors) ? source.authors : splitAuthors(source.author);
  const site = source.site || (isFileUrl(url) ? '' : hostnameOf(url));
  return {
    authors,
    groups: source.groups ?? [],
    site,
    title: pageName({ title: page.title, url }),
    published: source.published ?? '',
    accessed: localIso(annotation?.createdAt ?? Date.now()),
    url,
    ...(typeof options === 'string' ? { template: options } : options),
  };
}

export function citationPieces(style, fields) {
  const { authors, site, published, accessed, url } = fields;
  if (!['apa', 'mla', 'custom'].includes(style)) return [{ url, label: fields.title }];
  const title = withoutSite(fields.title, site);
  const personOf = personIn(fields.groups);
  if (style === 'apa') {
    const out = [];
    const lead = authors.length ? apaAuthors(authors, personOf) : '';
    const date = `(${apaDate(published)}).`;
    if (lead) out.push({ text: `${endWith(lead, '.')} ${date} ` }, { text: endWith(title, '.'), italic: true });
    else out.push({ text: endWith(title, '.'), italic: true }, { text: ` ${date}` });
    if (site && !sameName(site, lead || title)) out.push({ text: ` ${endWith(site, '.')}` });
    out.push({ text: ' ' }, { url, label: url });
    return out.filter((p) => p.url || p.text);
  }
  if (style === 'mla') {
    const out = [];
    if (authors.length && !(authors.length === 1 && sameName(authors[0], site))) {
      out.push({ text: `${endWith(mlaAuthors(authors, personOf), '.')} ` });
    }
    out.push({ text: `“${mlaTitle(title)}” ` });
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
  return templatePieces(fields.template ?? DEFAULT_TEMPLATE, { ...fields, title });
}

function templatePieces(template, fields) {
  const { dateFormat = 'iso', authorFormat = 'full', italicTitle = true, locale = 'en' } = fields;
  const values = {
    author: formatAuthors(fields.authors, authorFormat, personIn(fields.groups)),
    title: fields.title,
    site: /\{title\}/i.test(template) && sameName(fields.site, fields.title) ? '' : fields.site,
    published: formatDate(fields.published, dateFormat, locale),
    accessed: formatDate(fields.accessed, dateFormat, locale),
    url: fields.url,
  };
  const fill = (text) => {
    const out = [];
    let missing = false;
    let last = 0;
    for (const match of text.matchAll(/\{(\w+)\}/g)) {
      if (match.index > last) out.push({ text: text.slice(last, match.index) });
      last = match.index + match[0].length;
      const name = match[1].toLowerCase();
      if (!Object.hasOwn(values, name)) {
        out.push({ text: match[0] });
        continue;
      }
      if (!values[name]) missing = true;
      else if (name === 'url') out.push({ url: values.url, label: values.url });
      else out.push({ text: values[name], italic: (italicTitle && name === 'title') || undefined });
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return { out, missing };
  };
  const pieces = [];
  let first = true;
  for (const part of template.split(/(\[[^\[\]]*\])/)) {
    if (!part) continue;
    const optional = part.startsWith('[') && part.endsWith(']');
    const { out, missing } = fill(optional ? part.slice(1, -1) : part);
    if (optional && missing) continue;
    if (first && out.length) {
      const field = /^\[?\{(\w+)\}/.exec(part);
      if (out[0].text && !(field && Object.hasOwn(values, field[1].toLowerCase()))) {
        out[0] = { ...out[0], text: out[0].text.replace(/^[\s,.;:]+/, '') };
      }
      first = !out.some((p) => p.url || p.text);
    }
    pieces.push(...out);
  }
  return pieces.filter((p) => p.url || p.text);
}

export function citationText(style, fields) {
  return citationPieces(style, fields)
    .map((p) => (p.url ? p.label : p.text))
    .join('');
}
