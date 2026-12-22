import { sanitizeSource, splitAuthors } from '../shared/cite.js';

const meta = (doc, ...selectors) => {
  for (const selector of selectors) {
    const value = doc.querySelector(selector)?.getAttribute('content')?.trim();
    if (value) return value;
  }
  return '';
};

const allMeta = (doc, selector) =>
  [...doc.querySelectorAll(selector)].map((el) => el.getAttribute('content')?.trim()).filter(Boolean);

const nameOf = (value) => {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(nameOf).filter(Boolean).join(', ');
  if (value && typeof value === 'object') return nameOf(value.name);
  return '';
};

const ARTICLE = /Article|BlogPosting|SocialMediaPosting|Report/i;
const PAGE = /WebPage|Blog/i;
const OTHER_PEOPLE = /Comment|Review|Rating|Answer/i;

function linkedData(doc) {
  const found = [];
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    let data;
    try {
      data = JSON.parse(script.textContent);
    } catch {
      continue;
    }
    const queue = Array.isArray(data) ? [...data] : [data];
    while (queue.length && found.length < 50) {
      const item = queue.shift();
      if (!item || typeof item !== 'object') continue;
      if (Array.isArray(item['@graph'])) queue.push(...item['@graph']);
      found.push(item);
    }
  }
  const typeOf = (item) => [].concat(item['@type'] ?? []).join(' ');
  const resolve = (value) => {
    if (Array.isArray(value)) return value.map(resolve);
    if (!value || typeof value !== 'object' || value.name || !value['@id']) return value;
    return found.find((item) => item['@id'] === value['@id'] && item.name) ?? value;
  };
  const organisations = () => {
    const nodes = found.flatMap((item) => [item, ...[item.author, item.publisher].flat()]).map(resolve);
    const named = (pattern) => nodes.filter((node) => pattern.test(typeOf(node ?? {}))).map((node) => nameOf(node.name));
    const people = new Set(named(/Person/i));
    return named(/Organization/i).filter((name) => name && !people.has(name));
  };
  const read = (key) => {
    const having = found.filter((item) => item[key] && !OTHER_PEOPLE.test(typeOf(item)));
    const item = having.find((x) => ARTICLE.test(typeOf(x))) ?? having.find((x) => PAGE.test(typeOf(x))) ?? having[0];
    return resolve(item?.[key]);
  };
  return { read, organisations };
}

const looksLikeUrl = (value) => /^https?:\/\//i.test(value);

const ldNames = (value) =>
  [value].flat().flatMap((one) => {
    const name = nameOf(one);
    if (!name || looksLikeUrl(name)) return [];
    return /Organization/i.test(String(one?.['@type'] ?? '')) ? [name] : splitAuthors(name);
  });

function metaAuthors(values) {
  if (values.length !== 1) return values;
  const [value] = values;
  const bare = value.replace(/,\s*(?:Ph\.?D|M\.?D|Jr|Sr|II|III|IV)\.?$/, '');
  const sides = bare.split(',').map((side) => side.trim());
  const oneName = !/[;&]|\s(?:and|i|oraz)\s/.test(bare) && (sides.length === 1 || (sides.length === 2 && sides.some((side) => !side.includes(' '))));
  return oneName ? values : splitAuthors(value);
}

function authors(doc, ld) {
  for (const selector of ['meta[name="citation_author"]', 'meta[name="dc.creator" i]']) {
    const listed = metaAuthors(allMeta(doc, selector));
    if (listed.length) return listed;
  }
  const fromLd = ldNames(ld('author'));
  if (fromLd.length) return fromLd;
  const named = meta(doc, 'meta[name="author"]', 'meta[property="article:author"]', 'meta[name="parsely-author"]', 'meta[name="sailthru.author"]');
  if (named && !looksLikeUrl(named)) return splitAuthors(named);
  const byline = doc.querySelector('[itemprop="author"] [itemprop="name"], [itemprop="author"], [rel="author"], .byline .author, .author-name');
  const text = byline?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return text.length <= 120 ? splitAuthors(text) : [];
}

function site(doc, ld) {
  return (
    meta(doc, 'meta[property="og:site_name"]', 'meta[name="application-name"]', 'meta[name="citation_journal_title"]') ||
    nameOf(ld('publisher')) ||
    ''
  );
}

function published(doc, ld) {
  return (
    meta(
      doc,
      'meta[name="citation_publication_date"]',
      'meta[name="citation_date"]',
      'meta[property="article:published_time"]',
      'meta[name="dc.date" i]',
      'meta[name="DC.date.issued"]',
      'meta[name="date"]',
      'meta[name="pubdate"]',
      'meta[itemprop="datePublished"]',
    ) ||
    nameOf(ld('datePublished')) ||
    doc.querySelector('time[itemprop="datePublished"], article time[datetime], time[pubdate]')?.getAttribute('datetime') ||
    ''
  );
}

export function readSource(doc, url) {
  const { read, organisations } = linkedData(doc);
  return sanitizeSource({ authors: authors(doc, read), groups: organisations(), site: site(doc, read), published: published(doc, read), url });
}
