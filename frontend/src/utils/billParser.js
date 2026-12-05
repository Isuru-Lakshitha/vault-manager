// @ts-check
import { toCents, fromCents } from './money.js';

/**
 * @typedef {{ text: string, conf: number }} Line  conf is 0-100 (100 for PDF text)
 * @typedef {{ value: string, confidence: 'sure' | 'check', evidence: string }} Field
 */

const MIN_SURE_CONF = 80;

// One amount: optional Rs./Rs/LKR prefix, digits with commas, optional decimals, optional "/=".
const MONEY_TOKEN = /(?:(?:Rs\.?|LKR)\s*)?\d[\d,]*(?:\.\d+)?(?:\s*\/=)?/gi;

const TOP_LABEL =
  /\b(?:grand\s*total|amount\s+payable|total\s+amount\s+due|total\s+payable|net\s+amount|amount\s+due|total\s+due)\b/i;
const EXCLUDED_LABEL =
  /\b(?:sub[\s-]*total|total\s+(?:items?|qty|quantity)|tax|vat|sscl|nbt|discount|change|cash|balance\s+b\/f|previous\s+balance|arrears)\b/i;
const PLAIN_TOTAL = /\btotal\b/i;
const SUBTOTAL_LABEL = /\bsub[\s-]*total\b/i;
const TAX_LABEL = /\b(?:tax|vat|sscl|nbt)\b/i;
const DISCOUNT_LABEL = /\bdiscount\b/i;

/**
 * Parse one amount string into integer cents. Null if it is not a clean amount
 * (more than 2 decimals, no digits, other text).
 * @param {string} raw
 * @returns {number | null}
 */
export function parseMoney(raw) {
  const cleaned = String(raw ?? '')
    .replace(/\/=/g, '')
    .replace(/^\s*(?:Rs\.?|LKR)\s*/i, '')
    .replace(/,/g, '')
    .trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  return toCents(cleaned);
}

/**
 * Accept plain strings or { text, conf } and return trimmed Line objects.
 * @param {Array<string | { text: string, conf?: number }>} lines
 * @returns {Line[]}
 */
export function normalizeLines(lines) {
  return (lines ?? [])
    .map((l) => (typeof l === 'string' ? { text: l, conf: 100 } : { text: String(l?.text ?? ''), conf: l?.conf ?? 100 }))
    .map((l) => ({ text: l.text.trim(), conf: l.conf }))
    .filter((l) => l.text);
}

/**
 * The amount for a total: exactly one number after the label on the same line.
 * Any other number (item count, percentage, date) makes the line ambiguous.
 * The number needs a .dd decimal part, a Rs/LKR marker or "/=". Zero is rejected.
 * @param {string} text
 * @param {RegExpMatchArray} label
 * @returns {number | null}
 */
function amountAfter(text, label) {
  const rest = text.slice((label.index ?? 0) + label[0].length);
  const runs = rest.match(/\d[\d.,]*/g);
  if (!runs || runs.length !== 1) return null;
  const run = runs[0].replace(/[.,]+$/, '');
  const marked = /(?:Rs\.?|LKR)\s*\d/i.test(rest) || /\d\s*\/=/.test(rest);
  if (!marked && !/\.\d\d$/.test(run)) return null;
  const cents = parseMoney(run);
  return cents && cents > 0 ? cents : null;
}

/**
 * Lenient amount for tax/discount lines: the last amount on the line, so
 * "VAT 18% 180.00" gives 180.00. Only used for the sum check, never for a total.
 * @param {string} text
 * @param {RegExpMatchArray} label
 * @returns {number | null}
 */
function lastAmountAfter(text, label) {
  const rest = text.slice((label.index ?? 0) + label[0].length);
  const tokens = rest.match(MONEY_TOKEN);
  return tokens ? parseMoney(tokens[tokens.length - 1]) : null;
}

/**
 * Sum of the amounts of every line matching `labelRe`, skipping total lines.
 * @param {Line[]} lines
 * @param {RegExp} labelRe
 * @returns {{ found: boolean, cents: number }}
 */
function sumLabelled(lines, labelRe) {
  let found = false;
  let cents = 0;
  for (const { text } of lines) {
    if (TOP_LABEL.test(text)) continue;
    if (labelRe !== SUBTOTAL_LABEL && /\btotal\b/i.test(text)) continue;
    const m = text.match(labelRe);
    const amount = m ? lastAmountAfter(text, m) : null;
    if (amount === null) continue;
    found = true;
    cents += amount;
  }
  return { found, cents };
}

/**
 * @param {Line[]} lines
 * @param {number} totalCents
 * @returns {boolean} false only when the sums are known to disagree
 */
function sumsAgree(lines, totalCents) {
  const sub = sumLabelled(lines, SUBTOTAL_LABEL);
  if (!sub.found) return true;
  const tax = sumLabelled(lines, TAX_LABEL);
  const discount = sumLabelled(lines, DISCOUNT_LABEL);
  return sub.cents + tax.cents - discount.cents === totalCents;
}

/** @returns {Field} */
const blank = () => ({ value: '', confidence: 'check', evidence: '' });

/**
 * Find the bill total. Labels by priority; the amount must be on the same line.
 * @param {Array<string | { text: string, conf?: number }>} input
 * @returns {Field}
 */
export function findTotal(input) {
  const lines = normalizeLines(input);
  /** @type {Array<{ cents: number, conf: number, text: string }>} */
  const top = [];
  /** @type {Array<{ cents: number, conf: number, text: string }>} */
  const plain = [];

  for (const { text, conf } of lines) {
    const topLabel = text.match(TOP_LABEL);
    if (topLabel) {
      const cents = amountAfter(text, topLabel);
      if (cents !== null) top.push({ cents, conf, text });
      continue;
    }
    if (EXCLUDED_LABEL.test(text)) continue;
    const plainLabel = text.match(PLAIN_TOTAL);
    if (plainLabel) {
      const cents = amountAfter(text, plainLabel);
      if (cents !== null) plain.push({ cents, conf, text });
    }
  }

  const pool = top.length ? top : plain;
  if (!pool.length) return blank();
  if (new Set(pool.map((c) => c.cents)).size > 1) return blank();

  // Best evidence among lines that agree on the value.
  const best = pool.reduce((a, b) => (b.conf > a.conf ? b : a));
  const sure = top.length > 0 && best.conf >= MIN_SURE_CONF && sumsAgree(lines, best.cents);
  return {
    value: fromCents(best.cents).toFixed(2),
    confidence: sure ? 'sure' : 'check',
    evidence: best.text,
  };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';

/** Each pattern says which capture group is the day, month and year. */
const DATE_PATTERNS = [
  { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, order: 'ymd' },
  { re: /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, order: 'dmy' },
  { re: new RegExp(`\\b(\\d{1,2})[\\s-]+${MON}\\.?[\\s,-]+(\\d{4}|\\d{2})\\b`, 'gi'), order: 'dMy' },
  { re: new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4}|\\d{2})\\b`, 'gi'), order: 'Mdy' },
];

/**
 * Build a checked date, or null for an impossible date or a year outside 2000-2099.
 * @param {number} y @param {number} m @param {number} d @param {boolean} twoDigit @param {boolean} named (not a d/m/y numeric date)
 * @returns {{ iso: string, ambiguous: boolean, guess: boolean, short: boolean, proof: boolean } | null}
 */
function makeDate(y, m, d, twoDigit, named) {
  const year = twoDigit ? 2000 + y : y;
  if (year < 2000 || year > 2099 || m < 1 || m > 12 || d < 1) return null;
  const probe = new Date(Date.UTC(year, m - 1, d));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  const iso = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // Numeric day/month order is only a guess when both parts could be a month.
  const orderGuess = !named && d <= 12 && m <= 12 && d !== m;
  // proof: a numeric day above 12 shows the document writes day first.
  return { iso, ambiguous: twoDigit || orderGuess, guess: orderGuess, short: twoDigit, proof: !named && !twoDigit && d > 12 };
}

/**
 * Every date-shaped token in the text. `date` is null when the token is not a real date.
 * @param {string} text
 * @returns {Array<{ index: number, end: number, date: { iso: string, ambiguous: boolean, guess: boolean, short: boolean, proof: boolean } | null }>}
 */
function scanDates(text) {
  const found = [];
  for (const { re, order } of DATE_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const index = m.index ?? 0;
      let mo;
      let d;
      let ys;
      if (order === 'ymd') [ys, mo, d] = [m[1], +m[2], +m[3]];
      else if (order === 'dmy') [d, mo, ys] = [+m[1], +m[2], m[3]];
      else if (order === 'dMy') [d, mo, ys] = [+m[1], MONTHS.indexOf(m[2].toLowerCase()) + 1, m[3]];
      else [mo, d, ys] = [MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], m[3]];
      const date = makeDate(+ys, mo, d, ys.length === 2, order !== 'dmy');
      found.push({ index, end: index + m[0].length, date });
    }
  }
  // Longest first at a position; drop tokens that overlap an earlier one.
  found.sort((a, b) => a.index - b.index || b.end - a.end);
  const kept = [];
  for (const t of found) if (!kept.length || t.index >= kept[kept.length - 1].end) kept.push(t);
  return kept;
}

/**
 * Read one date. Sri Lankan numeric order is day/month/year.
 * @param {string} raw
 * @returns {{ iso: string, ambiguous: boolean } | null}
 */
export function parseDate(raw) {
  const text = String(raw ?? '').trim();
  const tokens = scanDates(text);
  if (tokens.length !== 1 || tokens[0].index !== 0 || tokens[0].end !== text.length) return null;
  const date = tokens[0].date;
  return date && { iso: date.iso, ambiguous: date.ambiguous };
}

const DUE_LABEL = /\b(?:due\s+date|pay\s+before|payment\s+due|last\s+date\s+for\s+payment|pay\s+on\s+or\s+before)\b/gi;
const BILL_LABEL = /\b(?:bill\s+date|invoice\s+date|statement\s+date|date)\b/gi;

/**
 * Label hits on one line, in order. A plain "Date" inside a due label
 * ("Due Date", "Last Date for Payment") is part of that label, not a bill date.
 * @param {string} text
 * @returns {Array<{ kind: 'due' | 'bill', index: number, end: number }>}
 */
function dateLabels(text) {
  /** @type {Array<{ kind: 'due' | 'bill', index: number, end: number }>} */
  const labels = [];
  for (const m of text.matchAll(DUE_LABEL)) {
    labels.push({ kind: 'due', index: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  for (const m of text.matchAll(BILL_LABEL)) {
    const index = m.index ?? 0;
    if (labels.some((l) => index >= l.index && index < l.end)) continue;
    labels.push({ kind: 'bill', index, end: index + m[0].length });
  }
  return labels.sort((a, b) => a.index - b.index);
}

/**
 * @typedef {{ iso: string, ambiguous: boolean, guess: boolean, short: boolean, conf: number, text: string }} DateHit
 */

/**
 * Find the bill date and due date. A due date needs a due label; a bill date
 * needs a bill label, or must be the only date in the whole text (then check).
 * Two different dates for one field, or two on one labelled segment, leave it blank.
 * @param {Array<string | { text: string, conf?: number }>} input
 * @returns {{ billDate: Field, dueDate: Field }}
 */
export function findDates(input) {
  const lines = normalizeLines(input);
  /** @type {Record<'bill' | 'due', DateHit[]>} */
  const hits = { bill: [], due: [] };
  const conflict = { bill: false, due: false };
  /** @type {Set<string>} */
  const allDates = new Set();
  /** @type {DateHit | null} */
  let anyDate = null;
  let dayFirstProven = false;

  for (const { text, conf } of lines) {
    const tokens = scanDates(text);
    for (const t of tokens) {
      if (!t.date) continue;
      if (t.date.proof) dayFirstProven = true;
      allDates.add(t.date.iso);
      anyDate ??= { ...t.date, conf, text };
    }
    const labels = dateLabels(text);
    labels.forEach((label, i) => {
      const stop = labels[i + 1]?.index ?? text.length;
      const inside = tokens.filter((t) => t.index >= label.end && t.index < stop);
      if (!inside.length) return;
      const valid = inside.filter((t) => t.date);
      const distinct = new Set(valid.map((t) => t.date?.iso));
      // A fake date or a second date beside the label means we cannot tell which is meant.
      if (valid.length !== inside.length || distinct.size > 1) {
        conflict[label.kind] = true;
        return;
      }
      const date = /** @type {NonNullable<typeof valid[0]['date']>} */ (valid[0].date);
      hits[label.kind].push({ ...date, conf, text });
    });
  }

  /** @param {'bill' | 'due'} kind @returns {Field} */
  const pick = (kind) => {
    const list = hits[kind];
    if (conflict[kind] || !list.length || new Set(list.map((h) => h.iso)).size > 1) return blank();
    const best = list.reduce((a, b) => (b.conf > a.conf ? b : a));
    // If another date proves day-first order, a pure day/month guess is no longer a guess.
    const unsure = list.some((h) => h.ambiguous && !(h.guess && dayFirstProven && !h.short)) || best.conf < MIN_SURE_CONF;
    return { value: best.iso, confidence: unsure ? 'check' : 'sure', evidence: best.text };
  };
  const billDate = pick('bill');
  const dueDate = pick('due');

  // The only date in the whole text, with no label at all, is a guess at the bill date.
  const noLabels = !hits.bill.length && !hits.due.length && !conflict.bill && !conflict.due;
  if (noLabels && allDates.size === 1 && anyDate) {
    Object.assign(billDate, { value: anyDate.iso, confidence: 'check', evidence: anyDate.text });
  }

  if (billDate.value && dueDate.value && dueDate.value < billDate.value) {
    billDate.confidence = 'check';
    dueDate.confidence = 'check';
  }
  return { billDate, dueDate };
}
