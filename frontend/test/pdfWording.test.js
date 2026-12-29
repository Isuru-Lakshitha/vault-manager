import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('PDF reports never claim to be certified, verified or signed', () => {
  assert.doesNotMatch(read('utils/pdfReport.js'),
    /certified|certification|official|audited transactions|verified (bank|&)|authorized signature|verification signature|integrity token|invoice hash|btoa\(/i);
});

test('a voucher for a reversed payment says so', () => {
  assert.match(read('utils/pdfReport.js'), /tx\.reversed_at \? 'REVERSED' : '✓ RECORDED'/);
});

test('the executive dossier uses the chosen month, not all-time totals', () => {
  const dossier = read('utils/pdfReport.js').split('generateExecutiveFinancialDossierPDF')[1];
  assert.match(dossier, /monthFigures\(analytics, month\)/);
  assert.doesNotMatch(dossier, /analytics\.(totalIncome|totalExpense|categoryData)|Monthly Equivalent/);
});

test('the app calls itself Vault Manager in PDFs and the privacy policy', () => {
  for (const path of ['utils/pdfReport.js', 'pages/Privacy.jsx']) assert.doesNotMatch(read(path), /Money Manager/);
});
