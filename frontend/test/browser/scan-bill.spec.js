import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';

// "Scan a bill" (components/BillScannerModal) with a real text PDF made here
// from the CEB fixture, read by pdf.js in the browser (text layer, not OCR).
const fixture = (name) => new URL(`../fixtures/bills/${name}`, import.meta.url);
const cebText = readFileSync(fixture('ceb-arrears.txt'), 'utf8');
const expected = JSON.parse(readFileSync(fixture('ceb-arrears.expected.json'), 'utf8'));

function cebPdf() {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  cebText.split('\n').forEach((line, i) => { if (line.trim()) doc.text(line, 36, 48 + i * 14); });
  return { name: 'ceb-bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from(doc.output('arraybuffer')) };
}

// The harness's onClose does nothing, so success shows as the toast, not a closed dialog.
// `seed` runs after the page loads (a reload would wipe the in-memory test data).
async function openWithBill(page, seed) {
  await page.goto('/test/browser/scan');
  const dialog = page.getByRole('dialog', { name: 'Scan a bill' });
  await expect(dialog).toBeVisible();
  if (seed) await seed();
  await dialog.locator('input[type="file"]').setInputFiles(cebPdf());
  // Read from the PDF's own text, not OCR.
  await expect(dialog.getByTestId('read-source')).toHaveText('Read from the PDF text', { timeout: 20000 });
  return dialog;
}

const api = (page, fn, arg) => page.evaluate(async ([body, a]) => {
  const vm = window.__vmApi;
  vm.invalidateCache();
  return new Function('vm', 'a', `return (async () => { ${body} })()`)(vm, a);
}, [fn, arg]);

const bills = (page) => api(page, 'return await vm.fetchBills();');
const bankBalance = (page) => api(page, "return (await vm.fetchAccounts()).find((x) => x.id === 'bank').balance;");
const transactions = (page) => api(page, 'return await vm.fetchTransactions();');

async function tickAndSave(dialog) {
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /I checked these details/ }).check();
  await expect(save).toBeEnabled();
  await save.click();
}

test('scan a bill: a CEB PDF fills the review form', async ({ page }) => {
  const dialog = await openWithBill(page);
  const amount = dialog.locator('[data-field="amount"]');
  await expect(amount.locator('input')).toHaveValue(expected.total);
  await expect(amount.getByLabel('Read with confidence')).toBeVisible();
  await expect(dialog.locator('[data-field="dueDate"] input')).toHaveValue(expected.dueDate);
  await expect(dialog.locator('[data-field="merchant"] input')).toHaveValue(/Ceylon Electricity Board/);
  await expect(dialog.getByRole('radio', { name: 'Bill to pay' })).toBeChecked();
  await expect(dialog.locator('[data-field="frequency"] select')).toHaveValue('Once');
  // AI isn't set up yet: the message shows and nothing changes.
  await dialog.getByRole('button', { name: 'Improve with AI' }).click();
  await expect(dialog.getByText("AI reading isn't set up yet")).toBeVisible();
  await expect(amount.locator('input')).toHaveValue(expected.total);
});

test('scan a bill: an unreadable file shows a plain message and lets you type the details', async ({ page }) => {
  await page.goto('/test/browser/scan');
  const dialog = page.getByRole('dialog', { name: 'Scan a bill' });
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not really a pdf') });
  await expect(dialog.getByRole('alert')).toHaveText('This PDF could not be opened. Choose another file.');
  await expect(dialog.getByRole('button', { name: 'Choose another file' })).toBeVisible();
  await expect(dialog.locator('[data-field="amount"] input')).toHaveValue('');
});

// Photo path: a PNG of the bill text goes through on-device OCR (tesseract, served locally).
test('scan a bill: a photo is read with on-device text recognition', async ({ page, context }) => {
  test.slow();
  const shot = await context.newPage();
  await shot.setViewportSize({ width: 900, height: 1000 });
  await shot.setContent(`<pre style="font:22px/1.5 monospace;color:#000;background:#fff;margin:24px">${cebText.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`);
  const png = await shot.screenshot({ fullPage: true });
  await shot.close();
  await page.goto('/test/browser/scan');
  const dialog = page.getByRole('dialog', { name: 'Scan a bill' });
  const started = Date.now();
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'ceb-photo.png', mimeType: 'image/png', buffer: png });
  await expect(dialog.getByTestId('read-source')).toHaveText('Read with on-device text recognition', { timeout: 60000 });
  console.log(`OCR took ${Date.now() - started} ms`);
  await expect(dialog.locator('[data-field="amount"] input')).toHaveValue(expected.total);
});

test('scan a bill: Save needs the check tick, then saves a bill to pay', async ({ page }) => {
  const dialog = await openWithBill(page);
  await tickAndSave(dialog);
  await expect(page.getByText('Bill saved', { exact: true })).toBeVisible();
  const saved = await bills(page);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ name: 'Ceylon Electricity Board (CEB)', amount: 7870, due_date: expected.dueDate, frequency: 'Once', currency: 'LKR' });
  expect(saved[0].paid).toBeFalsy();
});

test('scan a bill: saving as an expense debits the chosen account and keeps the receipt', async ({ page }) => {
  const dialog = await openWithBill(page);
  const before = await bankBalance(page);
  await dialog.getByRole('radio', { name: 'Expense' }).check();
  await dialog.getByLabel('Account', { exact: true }).selectOption('bank');
  await tickAndSave(dialog);
  await expect(page.getByText('Expense saved', { exact: true })).toBeVisible();
  expect(await bankBalance(page)).toBe(before - 7870);
  const tx = (await transactions(page)).find((t) => t.amount === 7870);
  expect(tx).toMatchObject({ type: 'Expense', date: expected.billDate, from_account_id: 'bank', receipt_name: 'ceb-bill.pdf' });
  expect(tx.receipt_url).toMatch(/^receipt:/);
});

test('scan a bill: a possible duplicate expense warns, and Save anyway still saves', async ({ page }) => {
  const dialog = await openWithBill(page, () => api(page, "await vm.createTransaction({ type: 'Expense', amount: 7870, date: a, category: 'Bills', notes: 'Ceylon Electricity Board (CEB) · Acc 1234567890', from_account_id: 'cash', to_account_id: '' });", expected.billDate));
  await dialog.getByRole('radio', { name: 'Expense' }).check();
  await dialog.getByLabel('Account', { exact: true }).selectOption('bank');
  await tickAndSave(dialog);
  await expect(dialog.getByRole('alert')).toContainText('already saved');
  expect((await transactions(page)).filter((t) => t.amount === 7870)).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Save anyway' }).click();
  await expect(page.getByText('Expense saved', { exact: true })).toBeVisible();
  expect((await transactions(page)).filter((t) => t.amount === 7870)).toHaveLength(2);
});

test('scan a bill: attach the bill to an existing transaction', async ({ page }) => {
  const dialog = await openWithBill(page, () => api(page, "await vm.createTransaction({ type: 'Expense', amount: 50, date: '2026-11-20', category: 'Bills', notes: 'Paid at counter', from_account_id: 'cash', to_account_id: '' });"));
  await dialog.getByRole('radio', { name: 'Attach to a transaction' }).check();
  await dialog.getByRole('radio', { name: /Paid at counter/ }).check();
  await tickAndSave(dialog);
  await expect(page.getByText('Bill attached to "Paid at counter"')).toBeVisible();
  const tx = (await transactions(page)).find((t) => t.notes === 'Paid at counter');
  expect(tx.receipt_url).toMatch(/^receipt:/);
  expect(tx.receipt_name).toBe('ceb-bill.pdf');
});

// payBill refuses a payment dated in a closed month; createBill does not check,
// so the bill is saved and the payment is not.
test('scan a bill: bill already paid keeps the bill when the payment fails', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vm_closed_months:browser-test', JSON.stringify({ '2026-11': { closed_at: '2026-12-01T00:00:00.000Z' } }));
  });
  const dialog = await openWithBill(page);
  const before = await bankBalance(page);
  await dialog.getByRole('radio', { name: 'Bill already paid' }).check();
  await dialog.getByLabel('Account', { exact: true }).selectOption('bank');
  await expect(dialog.locator('[data-field="date"] input')).toHaveValue(expected.billDate);
  await tickAndSave(dialog);
  await expect(dialog.getByRole('alert')).toContainText("Bill saved, but the payment wasn't recorded: 2026-11 is closed");
  await expect(dialog.getByRole('alert')).toContainText('Open Bills to pay it.');
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  const saved = await bills(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].paid).toBeFalsy();
  expect(await bankBalance(page)).toBe(before);
  expect((await transactions(page)).filter((t) => t.amount === 7870)).toHaveLength(0);
});
