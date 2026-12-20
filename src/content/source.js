import { sanitizeSource } from '../shared/cite.js';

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

const ARTICLE_TYPES = /Article|Posting|Report|WebPage|Blog|NewsArticle|ScholarlyArticle/i;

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
  const types = (item) => [].concat(item['@type'] ?? []).join(' ');
  return found.find((item) => ARTICLE_TYPES.test(types(item)) && (item.author || item.datePublished)) ?? found.find((item) => item.author || item.datePublished) ?? null;
}

const looksLikeUrl = (value) => /^https?:\/\//i.test(value);

function author(doc, ld) {
  const citation = allMeta(doc, 'meta[name="citation_author"], meta[name="dc.creator" i], meta[name="DC.creator"]');
  if (citation.length) return citation.join(', ');
  const fromLd = nameOf(ld?.author);
  if (fromLd && !looksLikeUrl(fromLd)) return fromLd;
  const named = meta(doc, 'meta[name="author"]', 'meta[property="article:author"]', 'meta[name="parsely-author"]', 'meta[name="sailthru.author"]');
  if (named && !looksLikeUrl(named)) return named;
  const byline = doc.querySelector('[itemprop="author"] [itemprop="name"], [itemprop="author"], [rel="author"], .byline .author, .author-name');
  const text = byline?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return text.length <= 120 ? text : '';
}

function site(doc, ld) {
  return (
    meta(doc, 'meta[property="og:site_name"]', 'meta[name="application-name"]', 'meta[name="citation_journal_title"]') ||
    nameOf(ld?.publisher) ||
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
    (typeof ld?.datePublished === 'string' ? ld.datePublished : '') ||
    doc.querySelector('time[itemprop="datePublished"], article time[datetime], time[pubdate]')?.getAttribute('datetime') ||
    ''
  );
}

// What a citation needs, read from the page when the text is highlighted.
export function readSource(doc, url) {
  const ld = linkedData(doc);
  return sanitizeSource({ author: author(doc, ld), site: site(doc, ld), published: published(doc, ld), url });
}
