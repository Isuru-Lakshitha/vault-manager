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
