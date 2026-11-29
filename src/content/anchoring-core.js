import { fold } from '../shared/search.js';

const WHITESPACE = /[\s​]+/g;
const SPACE_CHAR = /[\s​]/;

export function collapseWhitespace(text) {
  return text.replace(WHITESPACE, ' ');
}

export function normalizeWithMap(raw) {
  let text = '';
  const map = [];
  let inSpace = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (SPACE_CHAR.test(ch)) {
      if (inSpace) continue;
      inSpace = true;
      text += ' ';
    } else {
      inSpace = false;
      text += ch;
    }
    map.push(i);
  }
  return { text, map };
}

function commonSuffixLength(a, b) {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function commonPrefixLength(a, b) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

const MAX_CANDIDATES = 2000;

export function findQuote(text, quote, position) {
  const exact = collapseWhitespace(quote.exact || '').trim();
  if (!exact) return null;

  const prefix = collapseWhitespace(quote.prefix || '');
  const suffix = collapseWhitespace(quote.suffix || '');

  let best = null;
  let bestScore = -Infinity;
  let from = 0;
  for (let count = 0; count < MAX_CANDIDATES; count++) {
    const start = text.indexOf(exact, from);
    if (start === -1) break;
    const end = start + exact.length;

    let score =
      commonSuffixLength(prefix.trimEnd(), text.slice(Math.max(0, start - prefix.length), start).trimEnd()) +
      commonPrefixLength(suffix.trimStart(), text.slice(end, end + suffix.length).trimStart());
    if (position && Number.isFinite(position.start)) {
      score -= Math.abs(start - position.start) / (text.length + 1);
    }

    if (score > bestScore) {
      bestScore = score;
      best = { start, end };
    }
    from = start + 1;
  }
  return best;
}

export function describeQuote(text, start, end, contextLength) {
  while (start < end && text[start] === ' ') start++;
  while (end > start && text[end - 1] === ' ') end--;
  return {
    quote: {
      exact: text.slice(start, end),
      prefix: text.slice(Math.max(0, start - contextLength), start),
      suffix: text.slice(end, end + contextLength),
    },
    position: { start, end },
  };
}

const MAX_ERROR_RATIO = 0.2;
const MIN_FUZZY_LENGTH = 12;
const MAX_FUZZY_LENGTH = 1200;
const MAX_SEEDS = 40;
const MAX_SEED_HITS = 200;
const MAX_REGIONS = 3;

let foldedFor = null;
let foldedText = '';

function foldedCopy(text) {
  if (foldedFor !== text) {
    foldedFor = text;
    foldedText = fold(text);
  }
  return foldedText;
}

const reversed = (s) => s.split('').reverse().join('');

function bestMatch(hay, needle, from, to, anchored) {
  const m = needle.length;
  let prev = new Uint16Array(m + 1);
  let next = new Uint16Array(m + 1);
  for (let i = 0; i <= m; i++) prev[i] = i;
  let best = { end: from, cost: m };
  for (let pos = from; pos < to; pos++) {
    const ch = hay[pos];
    next[0] = anchored ? pos - from + 1 : 0;
    for (let i = 1; i <= m; i++) {
      const diagonal = prev[i - 1] + (needle[i - 1] === ch ? 0 : 1);
      const up = prev[i] + 1;
      const left = next[i - 1] + 1;
      next[i] = diagonal < up ? (diagonal < left ? diagonal : left) : up < left ? up : left;
    }
    if (next[m] < best.cost) best = { end: pos + 1, cost: next[m] };
    [prev, next] = [next, prev];
  }
  return best;
}

function candidateRegions(hay, needle) {
  const m = needle.length;
  const k = Math.min(12, Math.max(5, m >> 2));
  const step = Math.max(k, Math.ceil((m - k) / MAX_SEEDS));
  const band = Math.ceil(m * MAX_ERROR_RATIO) + k;

  const offsets = [];
  for (let o = 0; o + k <= m; o += step) offsets.push(o);
  const votes = new Map();
  for (const o of offsets) {
    const seed = needle.slice(o, o + k);
    if (!seed.trim()) continue;
    let hits = 0;
    for (let at = hay.indexOf(seed); at !== -1 && hits < MAX_SEED_HITS; at = hay.indexOf(seed, at + 1), hits++) {
      const bucket = Math.floor((at - o) / band);
      votes.set(bucket, (votes.get(bucket) ?? 0) + 1);
    }
  }

  const needed = offsets.length <= 2 ? 1 : 2;
  const ranked = [...votes]
    .map(([bucket, count]) => ({ bucket, score: count + (votes.get(bucket + 1) ?? 0) }))
    .filter((r) => r.score >= needed)
    .sort((a, b) => b.score - a.score);

  const chosen = [];
  for (const r of ranked) {
    if (chosen.length >= MAX_REGIONS) break;
    if (chosen.some((c) => Math.abs(c.bucket - r.bucket) <= 1)) continue;
    chosen.push(r);
  }
  return chosen.map(({ bucket }) => ({
    from: Math.max(0, bucket * band - band),
    to: Math.min(hay.length, (bucket + 2) * band + m + band),
  }));
}

export function findQuoteFuzzy(text, quote, position) {
  const exact = collapseWhitespace(quote.exact || '').trim();
  if (exact.length < MIN_FUZZY_LENGTH || exact.length > MAX_FUZZY_LENGTH) return null;

  const folded = foldedCopy(text);
  const aligned = folded.length === text.length;
  const hay = aligned ? folded : text;
  const needle = aligned ? fold(exact) : exact;
  const maxCost = Math.floor(needle.length * MAX_ERROR_RATIO);
  const prefix = (aligned ? fold(collapseWhitespace(quote.prefix || '')) : collapseWhitespace(quote.prefix || '')).trimEnd();
  const suffix = (aligned ? fold(collapseWhitespace(quote.suffix || '')) : collapseWhitespace(quote.suffix || '')).trimStart();

  let best = null;
  for (const { from, to } of candidateRegions(hay, needle)) {
    const forward = bestMatch(hay, needle, from, to, false);
    if (forward.cost > maxCost) continue;
    const backward = bestMatch(reversed(hay.slice(from, forward.end)), reversed(needle), 0, forward.end - from, true);
    let start = forward.end - backward.end;
    let end = forward.end;
    while (start < end && hay[start] === ' ') start++;
    while (end > start && hay[end - 1] === ' ') end--;
    if (end - start < needle.length - maxCost) continue;

    const context =
      commonSuffixLength(prefix, hay.slice(Math.max(0, start - prefix.length), start).trimEnd()) +
      commonPrefixLength(suffix, hay.slice(end, end + suffix.length).trimStart());
    const distance = position && Number.isFinite(position.start) ? Math.abs(start - position.start) : 0;
    const candidate = { start, end, cost: forward.cost, context, distance };
    if (
      !best ||
      candidate.cost < best.cost ||
      (candidate.cost === best.cost && (candidate.context > best.context || (candidate.context === best.context && candidate.distance < best.distance)))
    ) {
      best = candidate;
    }
  }
  foldedFor = null;
  foldedText = '';
  return best && { start: best.start, end: best.end, cost: best.cost };
}
