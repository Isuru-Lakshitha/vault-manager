// Accuracy report for the bill parser.
// Usage: node scripts/bill-accuracy.mjs [--dir test/fixtures/bills-private]
// Each <name>.txt needs a <name>.expected.json beside it:
//   { merchant, total, billDate, dueDate, currency, accountNo, category }
// A value means "the parser should read this"; null means "must be blank or check".
// Per field the result is: correct / safe (blank or check) / wrong-while-sure.
// Exits 1 if anything is wrong-while-sure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBill } from '../src/utils/billParser.js';

export const FIELDS = ['merchant', 'total', 'billDate', 'dueDate', 'currency', 'accountNo', 'category'];
const DEFAULT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures', 'bills');

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Merchant names may be shortened ("Dialog" vs "Dialog Axiata PLC"): accept one containing the other.
function sameValue(field, got, want) {
  if (field === 'merchant') {
    const g = norm(got), w = norm(want);
    return g !== '' && (g.includes(w) || w.includes(g));
  }
  if (field === 'accountNo') return norm(got).replace(/ /g, '') === norm(want).replace(/ /g, '');
  return String(got) === String(want);
}

// Plain fields (currency) may be a string instead of a Field object.
function asField(v) {
  if (v && typeof v === 'object') return v;
  return { value: v ?? '', confidence: v ? 'sure' : 'check', evidence: '' };
}

/** Returns { rows: [{name, field, status, got, want, confidence}], totals } */
export function evaluate(dir = DEFAULT_DIR) {
  const names = fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort();
  const rows = [];
  for (const name of names) {
    const text = fs.readFileSync(path.join(dir, `${name}.txt`), 'utf8');
    const expPath = path.join(dir, `${name}.expected.json`);
    if (!fs.existsSync(expPath)) continue;
    const expected = JSON.parse(fs.readFileSync(expPath, 'utf8'));
    const parsed = parseBill(text, { source: 'ocr' });
    for (const field of FIELDS) {
      if (!(field in expected)) continue;
      const f = asField(parsed[field]);
      const want = expected[field];
      const blank = f.value === '' || f.value == null;
      let status;
      if (blank || f.confidence !== 'sure') {
        // Not sure: safe, but count it as correct when it already holds the right value.
        status = !blank && want != null && sameValue(field, f.value, want) ? 'correct' : 'safe';
      } else if (want != null && sameValue(field, f.value, want)) {
        status = 'correct';
      } else {
        status = 'wrong-while-sure';
      }
      rows.push({ name, field, status, got: f.value, want, confidence: f.confidence });
    }
  }
  const totals = {};
  for (const field of FIELDS) totals[field] = { correct: 0, safe: 0, 'wrong-while-sure': 0 };
  for (const r of rows) totals[r.field][r.status]++;
  return { rows, totals };
}

function main() {
  const i = process.argv.indexOf('--dir');
  const dir = i > -1 ? path.resolve(process.argv[i + 1]) : DEFAULT_DIR;
  if (!fs.existsSync(dir)) {
    console.log(`No folder at ${dir}`);
    return;
  }
  const { rows, totals } = evaluate(dir);
  const count = new Set(rows.map((r) => r.name)).size;
  console.log(`Bill parser accuracy (${count} bills in ${dir})\n`);
  console.log('field        correct  safe  WRONG-WHILE-SURE');
  let sum = { correct: 0, safe: 0, 'wrong-while-sure': 0 };
  for (const field of FIELDS) {
    const t = totals[field];
    console.log(`${field.padEnd(12)} ${String(t.correct).padStart(7)} ${String(t.safe).padStart(5)} ${String(t['wrong-while-sure']).padStart(16)}`);
    for (const k of Object.keys(sum)) sum[k] += t[k];
  }
  console.log(`${'ALL'.padEnd(12)} ${String(sum.correct).padStart(7)} ${String(sum.safe).padStart(5)} ${String(sum['wrong-while-sure']).padStart(16)}`);
  const wrong = rows.filter((r) => r.status === 'wrong-while-sure');
  if (wrong.length) {
    console.log('\nWrong while sure:');
    for (const r of wrong) console.log(`  ${r.name}.${r.field}: got ${JSON.stringify(r.got)}, expected ${JSON.stringify(r.want)}`);
  }
  const safe = rows.filter((r) => r.status === 'safe' && r.want != null);
  if (safe.length) {
    console.log('\nCoverage gaps (blank/check although a value was expected):');
    for (const r of safe) console.log(`  ${r.name}.${r.field}: got ${JSON.stringify(r.got)} (${r.confidence}), expected ${JSON.stringify(r.want)}`);
  }
  if (wrong.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
