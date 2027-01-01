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
  // First use: the explainer comes first and nothing is sent until Continue.
  await expect(dialog.getByText("This sends this bill (image or PDF) to Anthropic (Claude) to read it. It isn't stored.")).toBeVisible();
  await expect(dialog.getByText("AI reading isn't set up yet")).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByText("AI reading isn't set up yet")).toBeVisible();
  await expect(amount.locator('input')).toHaveValue(expected.total);
  expect(await page.evaluate(() => localStorage.getItem('vm_ai_scan_explained'))).toBe('1');
  // Seen once: the next tap goes straight through.
  await dialog.getByRole('button', { name: 'Improve with AI' }).click();
  await expect(dialog.getByRole('button', { name: 'Continue' })).toHaveCount(0);
});

test('scan a bill: no AI button while AI reading is switched off', async ({ page }) => {
  const dialog = await openWithBill(page, () => page.evaluate(() => { window.__vmAiScanOff = true; }));
  await expect(dialog.locator('[data-field="amount"] input')).toHaveValue(expected.total);
  await expect(dialog.getByRole('button', { name: 'Improve with AI' })).toHaveCount(0);
});

// The harness stub (test/browser/aiScan-stub.js) lets the test hold the AI answer back.
test('scan a bill: a late AI answer for an old bill is ignored, and Save waits for AI', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dialog = await openWithBill(page, () => page.evaluate(() => {
    window.__vmAiScan = () => new Promise((resolve) => {
      window.__vmReleaseAi = () => resolve({ merchant: 'Someone Else', total: '1.00', dueDate: '2027-01-01', billDate: null, currency: 'LKR', accountNo: '999', subtotal: null, tax: null, lineItems: [] });
    });
  }));
  await dialog.getByRole('checkbox', { name: /I checked these details/ }).check();
  await dialog.getByRole('button', { name: 'Improve with AI' }).click();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByRole('button', { name: 'Asking AI…' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();

  // Start over while the request is out; the answer arrives with no form showing (no crash)...
  await dialog.getByRole('button', { name: 'Choose another file' }).click();
  await page.evaluate(() => window.__vmReleaseAi());
  await expect(dialog.getByRole('button', { name: /Choose a photo or PDF/ })).toBeVisible();

  // ...and a new scan of a bill is untouched by it.
  await page.evaluate(() => { window.__vmAiScan = undefined; });
  await dialog.locator('input[type="file"]').setInputFiles(cebPdf());
  await expect(dialog.getByTestId('read-source')).toHaveText('Read from the PDF text', { timeout: 20000 });
  await expect(dialog.locator('[data-field="amount"] input')).toHaveValue(expected.total);
  await expect(dialog.locator('[data-field="dueDate"] input')).toHaveValue(expected.dueDate);
  await expect(dialog.getByText(/AI read|AI · check|AI suggestions added/)).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Improve with AI' })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('scan a bill: Cancel on the AI explainer sends nothing and remembers nothing', async ({ page }) => {
  const dialog = await openWithBill(page, () => page.evaluate(() => { window.__vmAiCalls = 0; window.__vmAiScan = async () => { window.__vmAiCalls++; return { error: 'x' }; }; }));
  await dialog.getByRole('button', { name: 'Improve with AI' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  expect(await page.evaluate(() => window.__vmAiCalls)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('vm_ai_scan_explained'))).toBeNull();
});

test('scan a bill: fields stack in one column on narrow screens', async ({ page }) => {
  const dialog = await openWithBill(page);
  const amount = await dialog.locator('[data-field="amount"]').boundingBox();
  const currency = await dialog.locator('[data-field="currency"]').boundingBox();
  const expense = await dialog.getByRole('radio', { name: 'Expense' }).boundingBox();
  const bill = await dialog.getByRole('radio', { name: 'Bill to pay' }).boundingBox();
  if (page.viewportSize().width < 640) {
    expect(Math.abs(currency.x - amount.x)).toBeLessThan(2);
    expect(currency.y).toBeGreaterThan(amount.y);
    expect(Math.abs(bill.x - expense.x)).toBeLessThan(2);
  } else {
    expect(currency.x).toBeGreaterThan(amount.x);
  }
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

test('scan a bill: attaching over an existing receipt asks first', async ({ page }) => {
  const dialog = await openWithBill(page, () => api(page, "await vm.createTransaction({ type: 'Expense', amount: 50, date: '2026-11-20', category: 'Bills', notes: 'Has old receipt', from_account_id: 'cash', to_account_id: '', receipt_url: 'receipt:old', receipt_name: 'old.jpg' });"));
  await dialog.getByRole('radio', { name: 'Attach to a transaction' }).check();
  await dialog.getByRole('radio', { name: /Has old receipt/ }).check();
  await tickAndSave(dialog);
  await expect(dialog.getByRole('alert')).toContainText('already has a receipt');
  await expect(dialog.getByRole('button', { name: 'Attach instead' })).toHaveCount(0);
  let tx = (await transactions(page)).find((t) => t.notes === 'Has old receipt');
  expect(tx.receipt_url).toBe('receipt:old');
  await dialog.getByRole('button', { name: 'Replace receipt' }).click();
  await expect(page.getByText('Bill attached to "Has old receipt"')).toBeVisible();
  tx = (await transactions(page)).find((t) => t.notes === 'Has old receipt');
  expect(tx.receipt_url).toMatch(/^receipt:/);
  expect(tx.receipt_url).not.toBe('receipt:old');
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
  // The tick given in another mode does not carry over.
  await dialog.getByRole('checkbox', { name: /I checked these details/ }).check();
  await dialog.getByRole('radio', { name: 'Bill already paid' }).check();
  await expect(dialog.getByRole('checkbox', { name: /I checked these details/ })).not.toBeChecked();
  await dialog.getByLabel('Account', { exact: true }).selectOption('bank');
  // The payment date is not on the bill: it starts as today and needs a check (never the bill's date with ✓).
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const paid = dialog.locator('[data-field="paidDate"]');
  await expect(paid.locator('input')).toHaveValue(today);
  await expect(paid.getByText('Check', { exact: true })).toBeVisible();
  await expect(paid.getByLabel('Read with confidence')).toHaveCount(0);
  // Paid in the closed month, so payBill refuses it.
  await paid.locator('input').fill(expected.billDate);
  await tickAndSave(dialog);
  await expect(dialog.getByRole('alert')).toContainText("Bill saved, but the payment wasn't recorded: 2026-11 is closed");
  await expect(dialog.getByRole('alert')).toContainText('Open Bills to pay it.');
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  // No way to start over and save a second bill from here.
  await expect(dialog.getByRole('button', { name: 'Choose another file' })).toHaveCount(0);
  const saved = await bills(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].paid).toBeFalsy();
  expect(await bankBalance(page)).toBe(before);
  expect((await transactions(page)).filter((t) => t.amount === 7870)).toHaveLength(0);
});
