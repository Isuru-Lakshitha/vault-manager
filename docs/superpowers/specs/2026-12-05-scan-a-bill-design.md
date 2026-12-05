# Scan a bill: design

Date: 2026-12-05 · Branch: `claude/scan-a-bill` · Status: awaiting user approval

## Why

Typing bills and receipts into Vault Manager by hand is slow and error-prone. The user (in Sri Lanka, LKR) wants to photograph or pick a bill or receipt, as an image or a PDF, and have the app fill in the transaction or bill for them to check. Typical inputs: CEB/LECO electricity, NWSDB water, Dialog/SLT/Mobitel phone and internet, and supermarket receipts.

This is a money app. A wrong number saved silently is worse than a blank field. Accuracy and honesty about uncertainty matter more than how much gets filled in.

## Goals

- One **Scan a bill** screen that takes a JPG/PNG (HEIC where the browser can decode it) or a PDF.
- Read it **on the phone first**: exact text from text-based PDFs, OCR for images and scanned PDFs.
- Pre-fill a review form with: merchant/biller, total, date, due date, currency (LKR default), tax, line items, account/reference number, and a suggested category.
- Every field is marked **sure** or **check this**. Anything the scanner is not confident about is **blank** and highlighted.
- The user always reviews and confirms. Nothing is saved without a tap on Save.
- **Save as** one of three options:
  - Expense
  - Bill to pay
  - Bill, already paid
- An optional **Improve with AI** button sends this one bill to Claude for a better reading. It runs only when the user taps it.

## Non-goals

- Sinhala/Tamil OCR on the phone (only English Tesseract data is bundled). Sinhala/Tamil bills are covered by the AI button.
- Auto-updating an existing bill from a new scan (the user chose **not** to). A scan always creates a new record.
- Bulk scanning, email inbox import, or background scanning.
- Deploying the cloud function, enabling Blaze, or submitting the Play data-safety form. These are the user's steps; we prepare them.

## Anti-goals (failure even if it "works")

- Any invented or guessed amount, date or due date shown as filled-in and "sure".
- A bill image sent off the device without an explicit tap on **Improve with AI**.
- The Anthropic API key appearing in the app bundle, the repo, logs or Firestore.
- Saving a record by any path other than the existing validated APIs (`createTransaction`, `createBill`, `payBill`), or with float-rounding errors.
- Making first page load slower: pdf.js and Tesseract must load only when a scan starts.

## Decisions made with the user

1. **Both**, on the phone first and then the cloud: on-device scan always runs first, and the cloud is a second step.
2. Cloud runs **only when the user taps "Improve with AI"**: not automatic, not suggested by a pop-up.
3. Cloud provider: **Claude via a Firebase Cloud Function** (proposed, user did not object). The model starts as `claude-opus-5-5` (~LKR 6 per scan). The model name is one config value so the user can switch to Sonnet 5.5 (~LKR 3) or Haiku 5.5 (<LKR 1) later.
4. **Save as**: Expense / Bill to pay / Bill already paid. Default is *Bill to pay* when a due date or account number is found, otherwise *Expense*. The user can always switch.
5. **No auto-update** of existing bills. If a bill with the same (case-insensitive) name already exists, show a small note, "You already have a bill named CEB", and still create a new one.
7. Scanned bills default to **Once**. Because every scan creates a new bill, a Monthly default would pile up duplicate repeating bills, and paying a Monthly bill rolls it to next month (`advanceBill`). The user can still choose Monthly.
6. Approach **A**: the phone also reads PDFs, using `pdfjs-dist` (new dependency, loaded lazily). HEIC is accepted only when the browser can decode it. No extra HEIC library.

## Approaches considered

- **A. Phone reads images and PDFs; AI is an optional upgrade (chosen).**
  - Text PDFs (most utility e-bills) are read exactly and free, offline.
  - Costs one ~1 MB lazy-loaded package.
- **B. No new package; PDFs only through the AI.**
  - Smaller app.
  - But every PDF costs money, needs internet and leaves the phone. Rejected against "phone first".
- **C. Keep the old receipt scanner and add a separate bill scanner.**
  - Two near-identical screens to maintain. Rejected.

## How it works

### 1. Input

- `<input type="file" accept="image/*,application/pdf">`, the same pattern as today's `ReceiptScannerModal`. On Android/Capacitor this offers the camera or files.
- Limits: images ≤ 25 MB; PDFs ≤ 10 MB, with only the first 3 pages read.
- Anything else gets a clear message: "Choose a JPG, PNG or PDF".
- HEIC: try to decode via `<img>`. On failure say "This photo format can't be opened here. Choose JPG or PNG, or set your camera to 'Most compatible'."

### 2. Get text, on the phone

- **PDF**: lazy `import('pdfjs-dist')` and read the text layer of pages 1–3, rebuilding lines by y-position.
  - If a page has almost no text (< 20 characters), it is a scanned PDF: render it to a canvas (~2× scale) and OCR it.
  - The pdf.js worker is served from the app's own origin, the same way Tesseract's files are.
- **Image**: draw to canvas (max 2000 px long side, for OCR quality) and run the existing Tesseract path (`recognizeReceipt`).
  - Light pre-processing: grayscale and contrast stretch.
  - The stored receipt copy stays at today's compressed 900 px JPEG.
- Output: `{ text, source: 'pdf-text' | 'ocr', lines with OCR confidence }`.

### 3. Parse (pure function, unit-tested): `src/utils/billParser.js`

`parseBill(text, { source, lineConfidence }) → { fields, lineItems, kind }`. Each field is `{ value, confidence: 'sure' | 'check', evidence }`, or `value: ''` with `'check'` when not found. `evidence` is the source line, so the user can see where a value came from.

- **Amounts**
  - Accept `Rs.`, `Rs`, `LKR`, `/=`, and commas: `1,234.50`, `1,234/=`, `Rs. 4,250.00`.
  - Convert with `toCents` from `money.js`; never float maths.
  - Reject values with more than 2 decimals.
- **Total**, by priority of label:
  1. "Grand Total", "Amount Payable", "Total Amount Due", "Total Payable", "Net Amount", "Amount Due", "Total Due"
  2. A plain "Total"

  Never treat these as the total: "Sub Total/Subtotal", "Total Items/Qty", "Tax/VAT", "Discount", "Change", "Cash", "Balance B/F", "Previous Balance", "Arrears".
  - **sure**: exactly one distinct value among top-priority labels.
  - **blank**: two different values at the same top priority.
  - **check**:
    - the value came only from a plain "Total"
    - `subtotal + tax − discount` (when all are found) doesn't equal the total
    - the value is from OCR with low line confidence
- **Utility bills**: CEB/NWSDB bills show this month's charges and a total payable that includes arrears. Total = the *payable* amount. This month's charges are listed as a line item.
- **Dates**
  - Accept `2026-10-21`, `21/10/2026`, `21-10-2026`, `21.10.2026`, `21 Oct 2026`, `Oct 21, 2026`, `21-OCT-26`.
  - Sri Lankan order is **day/month**.
  - A numeric date where both parts are ≤ 12 (e.g. `05/06/2026`) is read as day/month but marked **check**.
  - Two-digit years are **check**.
  - Invalid dates (`31/02/2026`) are blank.
- **Bill date vs due date**
  - A due date comes only from a line labelled "Due Date", "Pay Before", "Payment Due", "Last Date for Payment", or "Pay on or before".
  - The bill date comes from "Bill Date", "Invoice Date", "Date", or "Statement Date".
  - An unlabelled date is used as the bill date only if it is the only date (**check**).
  - A due date earlier than the bill date → both **check**.
- **Merchant/biller**
  - First, a known-biller keyword list: CEB, LECO, NWSDB, Dialog, SLT/SLT-Mobitel, Mobitel, Hutch, Airtel, Keells, Cargills Food City, Arpico, Laugfs, Lanka IOC, Ceypetco. A match is **sure**, and the canonical name and default category are applied.
  - Otherwise the first text line with letters is used, marked **check**.
- **Account/reference number**
  - From "Account No", "A/C No", "Acct No", "Consumer No", "Connection No", "Reference No", "Invoice No", "Bill No", or "Telephone No".
  - **check** if from OCR.
- **Tax**: VAT, SSCL, NBT and "Tax" lines are listed as line items and summed into a tax field. They are **check** unless from PDF text.
- **Line items**
  - `description … amount` lines above the subtotal/total block.
  - Shown in a collapsible list and never added up into the total.
  - Saved only as a short text in notes (no new data model).
- **Currency**
  - LKR unless the text clearly names another currency next to the chosen total.
  - A mismatch with the chosen account's currency blocks saving, using the existing rules.
- **Category suggestion**
  - The biller map first: CEB/LECO/NWSDB → Utilities; telcos → Phone & Internet; supermarkets → Groceries; fuel → Transport.
  - Then the existing `autoCategorize.js`.
  - Used only if the category exists for this user; otherwise the default category is kept and marked **check**.
- **Kind**: `bill` if a due date or account number was found, else `receipt`. This sets the default **Save as**.
- **Source rule**: PDF-text values can be **sure**. OCR values are **sure** only when label and value share one line and that line's Tesseract confidence is ≥ 80; otherwise they are **check**.

The current `parseReceiptText` stays exported (as a wrapper) so existing tests and callers keep working.

### 4. Review screen: `BillScannerModal` replaces `ReceiptScannerModal`

- Opened from the same places as today's receipt scanner, labelled "Scan a bill".
- Layout, one column, mobile-first:
  - Preview (image, or PDF page 1)
  - **Save as** control
  - The fields
  - Collapsible "Line items" and "Text we read"
  - **Improve with AI** button
  - Save
- Each field shows a badge: ✓ (sure) or "Check" (amber). Blank required fields have a red outline.
- Required to save:
  - Expense: amount, date, account
  - Bill to pay: name, amount, due date, frequency
  - Bill already paid: name, amount, due date, payment date, account
- The existing "I checked these details" tick stays and must be ticked before Save is enabled.
- **Frequency** defaults to **Once** for every scanned bill (user decision 7). The user can switch it to Weekly/Monthly/Yearly on the review screen.
- For both bill options, the "You already have a bill named X" note appears when it applies.
- Today's duplicate-receipt check for Expenses is kept.
- New strings go through `src/i18n/messages.js` (English; Sinhala/Tamil fall back as today).

### 5. Saving (existing APIs only)

- **Expense**: `saveReceipt(image)`, then `createTransaction({ type: 'Expense', ... receipt_url })`, as today.
- **Bill to pay**: `createBill({ name, amount, due_date, frequency, category, notes, currency })`. A receipt image is attached only if the bill model and rules already allow it (builder to check). Otherwise it is not attached.
- **Bill, already paid**: `createBill(...)`, then `payBill(bill, { amount, date, account_id })`.
  - These are two separate commits.
  - If the payment fails, the bill stays saved and unpaid, and the user sees "Bill saved, but the payment wasn't recorded: <reason>. Open Bills to pay it."
- Amounts come from integer cents (`fromCents(toCents(x))`).

### 6. Improve with AI (cloud, one tap = one bill)

- **Client**
  - The first tap shows an explainer: "This sends this bill's image to Anthropic (Claude) to read it. It isn't stored." It has Continue / Cancel.
  - On Continue, the image (≤ 1600 px JPEG) or PDF (≤ 10 MB) is sent to a callable function `scanBill` via `httpsCallable` from the existing `firebase` package, so Auth (and App Check, if on) tokens are attached.
- **Function** (new `functions/` package, Node 22, Functions v2, region `asia-south1`):
  - Rejects calls that aren't signed in.
  - Daily limit: 20 scans per user, counted in a Firestore transaction on a server-only doc. The client can't write it (rules).
  - Validates the file type (jpeg/png/webp/pdf) and size.
  - Calls Claude with the official `@anthropic-ai/sdk`, using structured outputs: the same fields, each nullable with a confidence. The prompt says:
    - never guess; null if unreadable
    - amounts exactly as printed
    - Sri Lankan day/month dates
    - total = amount payable
  - The API key is a Firebase secret, never in code.
  - Does not log or store the image or the text. Logs only counts and the model name.
  - The model name is one setting.
- **Merging**
  - AI results go through the same validators as the phone result.
  - AI values fill blank fields.
  - Where the AI and the phone disagree, the field shows both and is **check**, so the user picks.
  - AI values are labelled "AI · check" and never auto-marked **sure**.
- **CSP**: add the functions endpoint to `connect-src` in `firebase.json`.
- **Not deployed here**: the user enables Blaze, creates the key, sets the secret, and deploys. Until then the button says "AI reading isn't set up yet".

### 7. Privacy and Play data-safety

- `src/pages/Privacy.jsx`: say that scanning runs on the device, and that tapping **Improve with AI** sends that one bill to Anthropic (Claude) through our server to read it, without being stored by us. Add Anthropic to the outside-services list.
- `docs/play-data-safety-scan-a-bill.md`: the exact form changes:
  - Photos and Financial info
  - Shared with a service provider
  - Optional, user-initiated
  - Encrypted in transit
  - Not retained

  The user submits the form.

## Testing and accuracy

- **Parser unit tests** (`test/bill-parser.test.js`) covering:
  - total vs subtotal/tax/discount/change
  - payable vs current charges with arrears
  - LKR with commas, `Rs.` and `/=`
  - every date format
  - ambiguous day/month
  - two-digit years
  - invalid dates
  - due vs bill date
  - conflicting totals → blank
  - account numbers
  - billers and categories
  - non-LKR currency
  - OCR noise
- **Sample set** `test/fixtures/bills/`: ~15 **synthetic** bills:
  - CEB, LECO, NWSDB, Dialog and SLT-Mobitel bills
  - Keells, Cargills and Arpico receipts
  - a fuel receipt
  - a restaurant bill with service charge
  - a USD invoice
  - an ambiguous two-totals receipt

  Each has its text (plus a text PDF and a PNG where useful) and an `expected.json`. Real user bills, if tried, go in a git-ignored `test/fixtures/bills-private/` and are never committed.
- **Accuracy script** `scripts/bill-accuracy.mjs` reports per field:
  - correct
  - safely blank or check
  - wrong while marked sure

  **Target: zero "wrong while sure".**
- **Function tests** with the Anthropic client mocked: no real API calls.
- **Browser tests** (Playwright, `window.__vmApi` seeding): load a fixture PDF; save as each of the three kinds; check phone and desktop sizes.
- Gates:
  - `npm test`, `npm run lint`, `npm run build`, `npm run test:browser`
  - the `code-reviewer`, `test-runner` and `security-auditor` agents

## Constraints

- framer-motion imports use `m as motion`.
- pdf.js and Tesseract are loaded only inside the scan flow.
- New dependencies need the user's yes at install time:
  - `pdfjs-dist` (frontend)
  - `firebase-functions`, `firebase-admin` and `@anthropic-ai/sdk` (new `functions/` package)
- No deploy, push or merge without approval. Hosting is being deployed by another session, so don't touch it.

## Calls made after the builder check (mine, for the user to check)

- **Category names** use the app's real names from `autoCategorize.js` (`⚡ Utilities`, `📱 Phone`, `🍔 Food`, `🚗 Transport`, `🛍️ Shopping`). The biller map points at those names. If the user's local category list (`vm_custom_categories`) lacks one, the field falls back to the screen's default and is marked **check**. No categories are created automatically.
- **Nothing from today's scanner is dropped.** "Attach to an existing transaction" stays as a fourth **Save as** option. The tax-deductible tick and tax category stay on the Expense form.
- **PDF receipts**: page 1 is rendered to the same 900 px JPEG and stored with `saveReceipt`. The duplicate check uses that image.
- **Bills get client-side checks** before `createBill`, because it doesn't validate today and only the rules check name, amount and due date:
  - frequency is one of Once/Weekly/Monthly/Yearly
  - amount is cents-valid and > 0
  - due date is a real date
  - name is ≤ 100 characters
  - notes are ≤ 500 characters
- **App Check is not enforced** on `scanBill` at first, because the Android app runs from bundled files where reCAPTCHA tokens may fail. Protection comes from sign-in plus the 20-per-day limit: the worst case is about LKR 120 per user per day on Opus. It can be turned on later.
- **`firebase.json`**: add a `functions` block only. The enforced CSP has no `connect-src`, so the feature works without a CSP change. The Report-Only CSP's `connect-src` gets the functions host so it stays quiet. Hosting settings are otherwise untouched.
- **Why not `backend/`**: it is a local Express + SQLite server that isn't deployed anywhere, so a small Firebase function is the simplest hosted option.
- **Entry point**: the scanner opens from one place (`App.jsx` `receiptScannerOpen`), so only that changes.

## Left to the builder

- pdf.js line rebuilding and render scale.
- Tesseract pre-processing.
- Visual styling within the app's existing look.
- Whether bills can carry a receipt image.
- How `functions/` is added to `firebase.json` without changing hosting.
- The exact AI JSON schema.
