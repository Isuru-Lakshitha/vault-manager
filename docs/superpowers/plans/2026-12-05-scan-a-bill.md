# Scan a bill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the receipt scanner with a "Scan a bill" screen that reads images and PDFs on the phone, pre-fills an Expense or Bill for review, and optionally asks Claude (on tap) for a better reading.

**Architecture:**
- A pure parser (`billParser.js`) turns text into fields, each marked `sure` or `check`.
- A text layer (`billText.js`) gets text from PDFs (pdf.js) or images (Tesseract).
- A pure review module (`billReview.js`) builds the form, merges AI results, validates and builds save payloads.
- The modal is thin UI over these.
- The AI path is a new Firebase callable function (`functions/`) using the Anthropic SDK with structured outputs.

**Tech Stack:** React 19 + Vite 8, `node --test`, Playwright, tesseract.js 7 (existing), `pdfjs-dist` (new), Firebase Functions v2 + `@anthropic-ai/sdk` (new `functions/` package).

**Spec:** `docs/superpowers/specs/2026-12-05-scan-a-bill-design.md`

## Global Constraints

- Never invent a value. Unknown → `value: ''`, `confidence: 'check'`. AI values are never `sure`.
- Money goes through `toCents` / `fromCents` from `frontend/src/utils/money.js`. No float maths. Amounts with > 2 decimals are rejected.
- Dates are output as `YYYY-MM-DD`, read day/month-first. Invalid calendar dates → blank.
- Saves only via `createTransaction`, `updateTransaction`, `createBill`, `payBill`, `saveReceipt` in `frontend/src/utils/api.js`.
- Scanned bills default to frequency `'Once'`. A scan never updates an existing bill.
- Nothing leaves the device unless the user taps **Improve with AI** and then Continue.
- pdf.js and tesseract are loaded only via dynamic `import()` inside the scan flow.
- framer-motion imports use `import { m as motion } from 'framer-motion'`.
- Category names used by the parser: `'⚡ Utilities'`, `'📱 Phone'`, `'🍔 Food'`, `'🚗 Transport'`, `'🛍️ Shopping'`.
- Limits:
  - images ≤ 25 MB
  - PDFs ≤ 10 MB, with only pages 1–3 read
  - AI image ≤ 1600 px JPEG
  - stored receipt image: 900 px JPEG, ≤ 700,000 characters (`saveReceipt`)
- AI function:
  - region `asia-south1`
  - 20 scans per user per day
  - the model comes from param `SCAN_MODEL`, default `claude-opus-5-5`
  - the key comes from secret `ANTHROPIC_API_KEY`
- UI text is inline English, like the current `ReceiptScannerModal`. `src/i18n/messages.js` is not used, because its test requires si/ta for every key and translations are out of scope. *(Deviation from spec §4, noted for the user.)*
- Installing `pdfjs-dist`, `firebase-functions`, `firebase-admin` and `@anthropic-ai/sdk` needs the user's yes first. Ask in one message at Task 5.
- No push, deploy or merge.

## Review Focus

1. **A receipt whose OCR splits "TOTAL" and its amount onto two lines.** Expect a blank or check total, never `sure` from a neighbouring line. Test in Task 1.
2. **A CEB bill with arrears, where "Amount Payable" ≠ "Current charges".** Expect total = payable (`sure` from PDF), with current charges as a line item. Test in Task 3.
3. **A non-LKR total (USD invoice) saved to an LKR account.** Expect currency `USD`, and saving is blocked with a clear message. Tests in Tasks 3 and 6.
4. **The AI disagreeing with a `sure` phone value.** Expect the field to drop to `check` and show both values, with nothing auto-chosen. Test in Task 6.
5. **"Bill, already paid" when `payBill` throws.** Expect the bill to be kept and the user told the payment wasn't recorded, with no retry loop and no second bill. Test in Task 6 (payload/flow) and Task 7 (browser).

---

### Task 1: Money and total parsing

**Files:**
- Create: `frontend/src/utils/billParser.js`
- Test: `frontend/test/bill-parser.test.js`

**Interfaces:**
- Produces:
  - `parseMoney(raw: string) → number | null`: integer cents, or null.
  - `findTotal(lines: Line[]) → Field`
  - Types:
    - `Line = { text: string, conf: number }`, where `conf` is 0–100 and 100 for PDF text
    - `Field = { value: string, confidence: 'sure'|'check', evidence: string }`
  - Money `value` is a 2-dp string like `'4250.00'`.

- [ ] **Step 1: Write failing tests**
  - `parseMoney('Rs. 4,250.00') === 425000`
  - `parseMoney('1,234/=') === 123400`
  - `parseMoney('LKR 99.5') === 9950`
  - `parseMoney('12.345') === null`
  - `parseMoney('abc') === null`
  - `findTotal`:
    - `['Sub Total 1,000.00','VAT 180.00','Grand Total 1,180.00']` → `{value:'1180.00', confidence:'sure'}`
    - `['Total 500.00']` → `check`
    - `['Amount Payable 4,250.00','Total Due 4,520.00']` → `value:''`
    - Lines that are never the total: `'Total Items 5'`, `'Cash 2,000.00'`, `'Change 820.00'`, `'Balance B/F 300.00'`, `'Arrears 270.00'`, `'Discount 50.00'`.
    - `['TOTAL','1,180.00']` (amount on the next line) → `value:''`. (Review Focus 1.)
    - `{text:'Grand Total 1,180.00', conf:62}` → `check`.
    - `['Sub Total 1,000.00','VAT 180.00','Grand Total 1,200.00']` → `check` (sum mismatch).
- [ ] **Step 2:** Run `cd frontend && node --test test/bill-parser.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `parseMoney` and `findTotal`.
  - Top-priority labels: Grand Total, Amount Payable, Total Amount Due, Total Payable, Net Amount, Amount Due, Total Due.
  - Low priority: a bare `Total`.
  - Excluded label regex as listed in spec §3.
  - The amount must be on the same line as its label.
  - `sure` needs `conf >= 80` and that the sum check passes or isn't possible.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** `git commit -m "Bill parser: money and total"`.

### Task 2: Dates

**Files:**
- Modify: `frontend/src/utils/billParser.js`
- Test: `frontend/test/bill-parser.test.js`

**Interfaces:**
- Produces:
  - `parseDate(raw: string) → { iso: string, ambiguous: boolean } | null`
  - `findDates(lines: Line[]) → { billDate: Field, dueDate: Field }`

- [ ] **Step 1: Write failing tests**
  - `parseDate` reads all of these as `2026-10-21`: `'2026-10-21'`, `'21/10/2026'`, `'21-10-2026'`, `'21.10.2026'`, `'21 Oct 2026'`, `'Oct 21, 2026'`, `'21-OCT-26'`.
  - `parseDate('05/06/2026')` → `{iso:'2026-06-05', ambiguous:true}`
  - `parseDate('21/10/26').ambiguous === true`
  - `parseDate('31/02/2026') === null`
  - `findDates(['Bill Date: 01/11/2026','Due Date: 21/11/2026'])` → billDate `'2026-11-01'` (sure), dueDate `'2026-11-21'` (sure)
  - `findDates(['21/10/2026'])` → billDate check, dueDate `''`
  - `findDates(['Date 10/11/2026','Pay before 01/11/2026'])` → both `check` (due before bill)
  - `findDates(['Date 01/11/2026','Date 02/11/2026'])` → billDate `''`
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement using the label lists from spec §3 ("Bill date vs due date").
  - An ambiguous or 2-digit-year date → `check`.
  - OCR `conf < 80` → `check`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: "Bill parser: dates".

### Task 3: Biller, account, tax, line items, currency, kind and `parseBill`

**Files:**
- Modify: `frontend/src/utils/billParser.js`, `frontend/src/utils/receiptOcr.js` (`parseReceiptText` becomes a wrapper)
- Test: `frontend/test/bill-parser.test.js`, `frontend/test/receipt-ocr.test.js` (must still pass unchanged)

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces:
  - `parseBill(input: string | Line[], opts?: { source?: 'pdf'|'ocr' }) → ParsedBill`
  - A string input is split into lines with `conf: 100` when `source==='pdf'`, else `conf: 100` too, because a plain-text caller has no confidence.
  - `ParsedBill = { merchant, total, subtotal, tax, billDate, dueDate, currency, accountNo, category: Field, lineItems: {description:string, amount:string}[], kind: 'bill'|'receipt', frequency: 'Once', knownBiller: boolean }`
  - `KNOWN_BILLERS: {name:string, match:RegExp, category:string}[]`

- [ ] **Step 1: Write failing tests**
  - CEB text with `'CEYLON ELECTRICITY BOARD'`, `'Account No: 0123456789'`, `'Current charges 3,980.00'`, `'Arrears 270.00'`, `'Amount Payable 4,250.00'`, `'Due Date 21/11/2026'`:
    - merchant `'Ceylon Electricity Board (CEB)'` sure
    - category `'⚡ Utilities'`
    - accountNo `'0123456789'`
    - total `'4250.00'` sure
    - lineItems include `{description:'Current charges', amount:'3980.00'}`
    - kind `'bill'`
    - frequency `'Once'`
  - Dialog bill → category `'📱 Phone'`.
  - Keells receipt → category `'🍔 Food'`, kind `'receipt'`.
  - Unknown shop:
    - merchant from the first letter line, `check`
    - category `''` `check`
  - `'VAT 180.00'` plus `'SSCL 25.00'` → tax `'205.00'`.
  - `'Total USD 120.00'` → currency `'USD'`. A default text has currency `'LKR'` sure. (Review Focus 3.)
  - `parseReceiptText` keeps its old return shape `{amount, merchant, date}`. `amount` is a number or `''`; existing tests are unchanged.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Biller list:
    - CEB, LECO and NWSDB → `'⚡ Utilities'`
    - Dialog, SLT/SLT-Mobitel, Mobitel, Hutch and Airtel → `'📱 Phone'`
    - Keells, Cargills Food City and Arpico → `'🍔 Food'`
    - Laugfs, Lanka IOC and Ceypetco → `'🚗 Transport'`
  - For an unknown biller, fall back to `predictCategory(merchant)` from `autoCategorize.js` (always `check`).
- [ ] **Step 4:** Run `node --test test/bill-parser.test.js test/receipt-ocr.test.js`. Expected: PASS.
- [ ] **Step 5:** Commit: "Bill parser: billers, tax, line items, parseBill".

### Task 4: Sample bill set and accuracy report

**Files:**
- Create:
  - `frontend/test/fixtures/bills/<name>.txt` and `<name>.expected.json` for ~15 synthetic bills: `ceb-arrears`, `leco`, `nwsdb`, `dialog-postpaid`, `slt-fibre`, `keells`, `cargills`, `arpico`, `ioc-fuel`, `restaurant-service-charge`, `usd-invoice`, `two-totals-ambiguous`, `ocr-noisy-receipt`, `pharmacy`, `ambiguous-date`
  - `frontend/scripts/bill-accuracy.mjs`
  - `frontend/test/bill-samples.test.js`
- Modify: `.gitignore` (add `frontend/test/fixtures/bills-private/`)

**Interfaces:**
- `expected.json` = `{ merchant, total, billDate, dueDate, currency, accountNo, category }`. Each is a value, or `null` meaning "must be blank or check".
- `bill-accuracy.mjs [--dir test/fixtures/bills-private]` prints per field: correct / safely blank-or-check / **wrong-while-sure**. It exits 1 if wrong-while-sure > 0.

- [ ] **Step 1:** Write the fixtures. They are made up: fake names, account numbers and amounts. No real personal data.
- [ ] **Step 2:** Write `bill-samples.test.js`. For every fixture, no field is `sure` with a value ≠ expected, and every non-null expected field equals the parsed value or is `check`.
- [ ] **Step 3:** Run. Fix the parser until it passes. Then run `node scripts/bill-accuracy.mjs` and record its table for the final report.
- [ ] **Step 4:** Commit: "Bill sample set and accuracy report".

### Task 5: Getting text from PDFs and images (needs the install yes)

**Files:**
- Create: `frontend/src/utils/billText.js`
- Test: `frontend/test/bill-text.test.js`
- Modify:
  - `frontend/src/utils/receiptOcr.js`: `recognizeReceipt` also returns `lines: Line[]` from `data.lines` (`text`, `confidence`)
  - `frontend/package.json`: add `pdfjs-dist`
  - `frontend/vite.config.js`: only if needed so the worker is served from the app's own origin via `?url` and not precached

**Interfaces:**
- Produces:
  - `linesFromPdfItems(items: {str:string, transform:number[]}[]) → string[]`: pure. Groups items by y (±2), sorts by x, joins with a space.
  - `readPdf(file: File) → Promise<{ lines: Line[], source: 'pdf'|'ocr', previewDataUrl: string }>`
    - pages 1–3
    - a page with < 20 chars of text is rendered at scale 2 and OCR'd
    - the preview is page 1 as a 900 px JPEG
  - `readImage(file: File) → Promise<{ lines: Line[], source: 'ocr', previewDataUrl: string }>`
    - rejects with `'Choose a JPG, PNG or PDF'` / the HEIC message from spec §1 when decode fails
    - OCR input ≤ 2000 px, grayscale + contrast stretch
  - `readBillFile(file: File) → same`. Dispatches by type and checks the size limits.

- [ ] **Step 1:** Ask the user once to approve installing `pdfjs-dist` here, and `firebase-functions`, `firebase-admin` and `@anthropic-ai/sdk` for Task 8. Stop until they answer.
- [ ] **Step 2:** Write failing tests for `linesFromPdfItems`:
  - two items with the same y (x=10 `'Amount Payable'`, x=200 `'4,250.00'`) → `['Amount Payable 4,250.00']`
  - items at y=700 and y=680 → two lines, top first
- [ ] **Step 3:** Run. FAIL. Then implement. Run. PASS.
- [ ] **Step 4:** `npm install pdfjs-dist` and implement `readPdf` / `readImage` / `readBillFile`.
- [ ] **Step 5:** `npm run build`. Expected: pass, and the pdf.js chunk is not part of the entry chunk. Check with `ls dist/assets` against the entry imports.
- [ ] **Step 6:** Commit: "Read bill text from PDFs and images".

### Task 6: Review logic (pure)

**Files:**
- Create: `frontend/src/utils/billReview.js`
- Test: `frontend/test/bill-review.test.js`

**Interfaces:**
- Consumes: `ParsedBill` (Task 3).
- Produces:
  - `initialForm(parsed: ParsedBill, today: string) → Form`
    - `Form = { saveAs: 'expense'|'bill'|'billPaid'|'attach', fields: {merchant, amount, date, dueDate, currency, accountNo, category, tax, notes, frequency}: Field, lineItems }`
    - `saveAs` is `'bill'` when `parsed.kind==='bill'`, else `'expense'`.
  - `mergeAi(form: Form, ai: AiResult) → Form`
    - AI values fill blanks with `confidence:'check'`, `source:'ai'`.
    - On a disagreement the field becomes `check`, with `alt: aiValue`.
    - `AiResult` = the function's validated output (Task 8).
  - `validate(form: Form, ctx: { accounts, bills }) → { ok: boolean, errors: Record<string,string>, notes: string[] }`
    - Required fields per mode as in spec §4.
    - Bill checks:
      - frequency is one of Once/Weekly/Monthly/Yearly
      - amount > 0
      - name ≤ 100 characters
      - notes ≤ 500 characters
    - A currency ≠ the account's currency → error `'This bill is in USD but the account is LKR'`.
    - A same-name bill (case-insensitive) → note `'You already have a bill named CEB'`.
  - `toTransaction(form, { accountId, receiptUrl, receiptName }) → object` for `createTransaction`.
  - `toBill(form) → object` for `createBill`.
  - `toPayment(form, accountId) → object` for `payBill`.
  - Amounts are `fromCents(toCents(x))`.

- [ ] **Step 1:** Write failing tests:
  - defaults per kind
  - frequency `'Once'`
  - AI fills a blank total
  - AI disagreeing with a `sure` total → `check` + `alt` (Review Focus 4)
  - a missing due date blocks `'bill'`
  - the USD→LKR account error (Review Focus 3)
  - the duplicate-name note
  - `toBill` never includes `paid`
  - `toTransaction` amount `'0.10'` + `'0.20'` cases round correctly
- [ ] **Step 2:** Run FAIL → implement → run PASS.
- [ ] **Step 3:** Commit: "Bill review logic".

### Task 7: BillScannerModal (UI) and wiring

**Files:**
- Create: `frontend/src/components/BillScannerModal.jsx`
- Delete: `frontend/src/components/ReceiptScannerModal.jsx`
- Modify:
  - `frontend/src/App.jsx:908` (and the import): use `BillScannerModal`
  - `frontend/test/browser/main.jsx`: add route `/test/browser/scan` rendering `<BillScannerModal isOpen onClose={()=>{}}/>`
- Test: `frontend/test/browser/scan-bill.spec.js`, plus a fixture PDF generated in the test with jspdf (already a dependency) from `ceb-arrears.txt`

**Interfaces:**
- Consumes: `readBillFile` (Task 5), `parseBill` (Task 3), `initialForm` / `validate` / `mergeAi` / `to*` (Task 6), `requestAiScan` (Task 8; until then a stub returning `{ error: 'AI reading isn't set up yet' }`).

- [ ] **Step 1:** Write a failing Playwright spec. Seed data with `window.__vmApi`.
  - Uploading the CEB PDF shows Amount `4250.00` with a ✓ badge, Due date `2026-11-21`, and Save as "Bill to pay".
  - Saving without the "I checked these details" tick is disabled. After ticking, saving creates the bill (`fetchBills` has name CEB, frequency `Once`).
  - Switching to Expense with account `bank` saves a transaction, and the account balance drops by 4250.
  - Bill, already paid: seed an account in USD so `payBill` throws. Expect the bill to exist unpaid and the message "Bill saved, but the payment wasn't recorded" (Review Focus 5).
  - The test runs on both the desktop and mobile projects.
- [ ] **Step 2:** Run `npx playwright test scan-bill`. Expected: FAIL.
- [ ] **Step 3:** Build the modal per spec §4:
  - Fields show a ✓ or amber "Check" badge, plus `alt` from AI as "AI read X · use it".
  - Keep today's attach-to-existing flow, tax-deductible tick and duplicate-receipt warning (now "Save anyway").
  - "Bill, already paid" runs `createBill`, then `payBill`; on a `payBill` error, show the partial-save message.
  - Single column under 640 px.
- [ ] **Step 4:** Run the spec. PASS. Run `npm test && npm run lint`.
- [ ] **Step 5:** Commit: "Scan a bill screen replaces receipt scanner".

### Task 8: Improve with AI (function + client)

**Files:**
- Create:
  - `functions/package.json` (Node 22, `"test": "node --test test/*.test.js"`)
  - `functions/index.js`
  - `functions/scanBill.js`
  - `functions/test/scanBill.test.js`
  - `frontend/src/utils/aiScan.js`
- Modify:
  - `firebase.json`: add `"functions": [{ "source": "functions", "codebase": "default" }]`, and add `https://asia-south1-money-manager-isuru.cloudfunctions.net` to the **Report-Only** CSP `connect-src` only
  - `.github/workflows/ci.yml`: add a `functions` job (npm ci, npm test, npm audit) mirroring `backend`

**Interfaces:**
- `handleScanBill({ auth, data }, { anthropic, db, model, now }) → Promise<AiResult>`: pure-ish, with injected dependencies for tests.
  - `data = { mime: 'image/jpeg'|'image/png'|'image/webp'|'application/pdf', base64: string }`. Max decoded size: 5 MB for images, 10 MB for PDFs.
  - Throws `HttpsError('unauthenticated')` / `('invalid-argument')` / `('resource-exhausted', 'Daily AI scan limit reached (20)')`.
  - The usage counter is at `aiScanUsage/{uid}_{YYYY-MM-DD}` (Asia/Colombo date) and incremented in a transaction before the API call. The existing catch-all rule already denies clients.
  - It calls `anthropic.messages.create({ model, max_tokens: 4096, output_config: { format: { type:'json_schema', schema } }, messages:[{ role:'user', content:[ image or document block, { type:'text', text: PROMPT } ] }] })`.
    - The schema fields: merchant, total, subtotal, tax, billDate, dueDate, currency, accountNo, lineItems. Each is nullable, with a `confidence: 'high'|'low'`.
    - It checks `stop_reason` (`refusal` / `max_tokens` → `HttpsError('unavailable')`).
    - Then it validates the output: amounts by regex `^\d+(\.\d{1,2})?$`, ISO dates, string lengths.
  - It never logs the image or text.
- `AiResult = { merchant, total, subtotal, tax, billDate, dueDate, currency, accountNo: string|null, lineItems: {description, amount}[] }`
- `exports.scanBill = onCall({ region:'asia-south1', secrets:[ANTHROPIC_API_KEY], memory:'512MiB', timeoutSeconds:60 }, req => handleScanBill(req, realDeps))`
- `requestAiScan(file: File | dataUrl) → Promise<AiResult | { error: string }>` in `aiScan.js`.
  - Lazy-imports `firebase/functions` and calls `httpsCallable(getFunctions(app,'asia-south1'),'scanBill')`.
  - Maps `not-found` / `internal` from an undeployed function to `"AI reading isn't set up yet"`.

- [ ] **Step 1:** Write failing function tests with a fake anthropic client and an in-memory db:
  - no auth → unauthenticated
  - a bad mime → invalid-argument
  - the 21st call of the day → resource-exhausted
  - valid output passes through
  - an amount like `'4,250'` in the output → that field nulled
  - a refusal stop_reason → unavailable
  - a `console.log` spy shows no base64 and no bill text
- [ ] **Step 2:** `cd functions && npm install firebase-functions firebase-admin @anthropic-ai/sdk` (approved in Task 5). Run the tests: FAIL. Implement: PASS.
- [ ] **Step 3:** Wire `requestAiScan` into the modal:
  - The first tap shows the explainer (spec §6) with Continue / Cancel. The "seen" flag is stored in localStorage `vm_ai_scan_explained`.
  - Then call it and `mergeAi`.
  - Add a browser test: with `httpsCallable` unavailable, the button shows "AI reading isn't set up yet" and form values are unchanged.
- [ ] **Step 4:** Run `npm test`, `npm run lint`, `npx playwright test scan-bill`, and `cd functions && npm test`. All PASS.
- [ ] **Step 5:** Commit: "Improve with AI: scanBill function and client".

### Task 9: Privacy page and Play data-safety notes

**Files:**
- Modify: `frontend/src/pages/Privacy.jsx` (the "outside services" paragraph at line ~58)
- Create: `docs/play-data-safety-scan-a-bill.md`
- Test: `frontend/test/csp.test.js` or a new assertion in an existing privacy test (if one exists; else add `frontend/test/privacy.test.js`) checking that the text mentions "Anthropic" and "Improve with AI"

- [ ] **Step 1:** Write the failing assertion. Run it: FAIL.
- [ ] **Step 2:** Replace "Receipt scanning runs on your device." with: "Bill scanning runs on your device. If you tap Improve with AI, that one bill image or PDF is sent through our server to Anthropic (Claude) to read it; we don't store it, and Anthropic doesn't use it to train models." Write the data-safety checklist per spec §7. Run: PASS.
- [ ] **Step 3:** Commit: "Privacy: explain optional AI bill reading".

### Task 10: Full verification and review

- [ ] `cd frontend && npm test && npm run lint && npm run build && npm run test:browser`. Expected: all pass. Also `cd ../functions && npm test`.
- [ ] Use the webapp-testing skill or the browser pane on `npm run dev:test` → `/test/browser/scan`. Upload the CEB PDF and a PNG receipt. Take screenshots at 375×812 and 1280×800, and check the console for errors.
- [ ] Run `node scripts/bill-accuracy.mjs` and save the table to the session notes folder.
- [ ] Run the code-reviewer, test-runner and security-auditor agents in parallel. The security-auditor's focus: uploads, the function's auth/limits/logging, and that the key is not in the bundle (`grep -r ANTHROPIC dist/` is empty). Fix real findings and re-run.
- [ ] Final commit on `claude/scan-a-bill`. Report the accuracy results in plain English. Do not push or merge.
