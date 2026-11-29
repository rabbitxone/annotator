import { displayAddress } from './url.js';

const NON_ASCII = /[^\x00-\x7f]/gu;
const MARKS = /\p{M}/gu;
const SPECIAL = { ł: 'l', đ: 'd', ø: 'o', ħ: 'h', ı: 'i' };

function foldChar(ch) {
  if (SPECIAL[ch]) return SPECIAL[ch];
  const base = ch.normalize('NFD').replace(MARKS, '');
  return base.length === ch.length && base ? base : ch;
}

export function fold(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(NON_ASCII, foldChar);
}

let lastRaw = null;
let lastTokens = [];

export function parseQuery(raw) {
  if (raw === lastRaw) return lastTokens;
  lastRaw = raw;
  lastTokens = [];
  for (const m of fold(raw).matchAll(/"([^"]+)"|\S+/g)) {
    const token = (m[1] ?? m[0]).replace(/\s+/g, ' ').trim();
    if (token) lastTokens.push(token);
  }
  return lastTokens;
}

function matchesAll(tokens, fields) {
  if (!tokens.length) return true;
  const haystack = fields.filter((v) => typeof v === 'string' && v).map(fold).join('\n');
  return tokens.every((token) => haystack.includes(token));
}

const annotationFields = (annotation, page) => [annotation.quote?.exact, annotation.note, page.title, displayAddress(page.url), page.note];

export function annotationMatches(query, annotation, page) {
  return matchesAll(parseQuery(query), annotationFields(annotation, page));
}

export function pageMatches(query, page) {
  const tokens = parseQuery(query);
  if (!tokens.length) return true;
  if (matchesAll(tokens, [page.title, displayAddress(page.url), page.note])) return true;
  return page.annotations.some((annotation) => matchesAll(tokens, annotationFields(annotation, page)));
}

export function hitRanges(text, query) {
  const tokens = parseQuery(query);
  if (!tokens.length) return [];
  const haystack = fold(text);
  if (haystack.length !== text.length) return [];
  const ranges = [];
  for (const token of tokens) {
    for (let at = haystack.indexOf(token); at !== -1; at = haystack.indexOf(token, at + token.length)) ranges.push([at, at + token.length]);
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}
