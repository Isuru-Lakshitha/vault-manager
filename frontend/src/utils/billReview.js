// Pure review logic for "Scan a bill": builds the review form from a parsed bill,
// merges an optional AI result, validates per "Save as" mode and builds the
// payloads for createTransaction / createBill / payBill. No React, no Firebase.
import { toCents, fromCents, isValidMoney } from './money.js';

export const FREQUENCIES = ['Once', 'Weekly', 'Monthly', 'Yearly'];
export const SAVE_MODES = ['expense', 'bill', 'billPaid', 'attach'];

const NOTES_MAX = 500;
const NAME_MAX = 100;

// parsed field -> form field
const FIELD_MAP = {
  merchant: 'merchant',
  total: 'amount',
  billDate: 'date',
  dueDate: 'dueDate',
  currency: 'currency',
  accountNo: 'accountNo',
  category: 'category',
  tax: 'tax',
};
const MONEY_FIELDS = new Set(['amount', 'tax']);
const DATE_FIELDS = new Set(['date', 'dueDate']);

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';
const str = (v) => (isBlank(v) ? '' : String(v));

function isRealDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isMoneyString(s) {
  return /^\d+(\.\d{1,2})?$/.test(String(s)) && isValidMoney(Number(s));
}

function sameValue(name, a, b) {
  if (MONEY_FIELDS.has(name)) return toCents(a) === toCents(b);
  if (name === 'currency') return String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/** Validate/normalise one AI value for a form field; returns '' when unusable. */
function cleanAiValue(name, v) {
  if (isBlank(v)) return '';
  if (MONEY_FIELDS.has(name)) return isMoneyString(v) ? String(v) : '';
  if (DATE_FIELDS.has(name)) return isRealDate(v) ? v : '';
  if (name === 'currency') return /^[A-Za-z]{3}$/.test(String(v).trim()) ? String(v).trim().toUpperCase() : '';
  return String(v).trim();
}

function cleanLineItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((i) => i && !isBlank(i.description) && isMoneyString(i.amount))
    .map((i) => ({ description: String(i.description).trim(), amount: String(i.amount) }));
}

/**
 * Build the review form from a parsed bill.
 * Form = { saveAs, fields: { merchant, amount, date, dueDate, currency, accountNo,
 *   category, tax, paidDate, notes, frequency }, lineItems }
 * Each field: { value, confidence: 'sure'|'check', evidence?, source?, alt? }.
 * A date defaulted to `today` carries `defaultedValue`; mergeAi treats it as blank only while value still equals it.
 */
export function initialForm(parsed, today) {
  const fields = {};
  for (const [from, to] of Object.entries(FIELD_MAP)) {
    const p = parsed[from] || {};
    fields[to] = { ...p, value: str(p.value), confidence: p.confidence === 'sure' ? 'sure' : 'check' };
  }
  if (isBlank(fields.date.value)) {
    fields.date = { value: today, confidence: 'check', evidence: '', defaultedValue: today };
  }
  // "Bill already paid": the payment date is not on the bill, so it starts as today
  // and always needs a check. Separate from `date` so the bill's issue date never
  // becomes the payment date and AI (mergeAi) never fills it.
  fields.paidDate = { value: today, confidence: 'check', evidence: '' };
  fields.notes = { value: '', confidence: 'check' };
  fields.frequency = { value: 'Once', confidence: 'sure' };
  return {
    saveAs: parsed.kind === 'bill' ? 'bill' : 'expense',
    fields,
    lineItems: Array.isArray(parsed.lineItems) ? parsed.lineItems.map((i) => ({ ...i })) : [],
  };
}

/**
 * Merge a validated AiResult into the form (returns a new form).
 * AI never produces 'sure' and never overwrites a non-blank value or a user edit.
 */
export function mergeAi(form, ai) {
  const next = { ...form, fields: { ...form.fields }, lineItems: form.lineItems.map((i) => ({ ...i })) };
  if (!ai) return next;
  for (const [from, to] of Object.entries(FIELD_MAP)) {
    const aiValue = cleanAiValue(to, ai[from]);
    const cur = next.fields[to];
    if (!aiValue || !cur) continue;
    const isUser = cur.source === 'user';
    const stillDefault = cur.defaultedValue !== undefined && cur.value === cur.defaultedValue;
    if (!isUser && (isBlank(cur.value) || stillDefault)) {
      const { defaultedValue: _d, alt: _a, ...rest } = cur;
      next.fields[to] = { ...rest, value: aiValue, confidence: 'check', source: 'ai' };
    } else if (!sameValue(to, cur.value, aiValue)) {
      next.fields[to] = isUser ? { ...cur, alt: aiValue } : { ...cur, confidence: 'check', alt: aiValue };
    }
  }
  if (next.lineItems.length === 0) next.lineItems = cleanLineItems(ai.lineItems);
  return next;
}

const val = (form, name) => str(form.fields[name]?.value).trim();

/**
 * Validate the form for its saveAs mode.
 * ctx = { accounts: [{id,name,currency,archived}], bills: [{id,name}],
 *         accountId?: selected account id, transactionId?: selected transaction (attach mode),
 *         displayCurrency?: what createBill uses for a blank currency (default 'LKR') }
 * Returns { ok, errors: { field: message }, notes: string[] }.
 */
export function validate(form, ctx = {}) {
  const { accounts = [], bills = [], accountId = '', transactionId = '', displayCurrency = '' } = ctx;
  const mode = form.saveAs;
  const errors = {};
  const notes = [];
  const required = 'Required';

  if (mode === 'attach') {
    if (isBlank(transactionId)) errors.transaction = 'Choose a transaction';
    return { ok: Object.keys(errors).length === 0, errors, notes };
  }

  const usesAccount = mode === 'expense' || mode === 'billPaid';
  const isBill = mode === 'bill' || mode === 'billPaid';

  const amount = val(form, 'amount');
  if (!amount) errors.amount = required;
  else if (!isMoneyString(amount) || toCents(amount) <= 0) errors.amount = 'Enter an amount above 0 with up to 2 decimals';

  if (mode === 'expense' || mode === 'billPaid') {
    const dateField = mode === 'billPaid' ? 'paidDate' : 'date';
    const d = val(form, dateField);
    if (!d) errors[dateField] = required;
    else if (!isRealDate(d)) errors[dateField] = 'Enter a valid date';
  }
  if (isBill) {
    const name = val(form, 'merchant');
    if (!name) errors.merchant = required;
    else if (name.length > NAME_MAX) errors.merchant = `Name must be ${NAME_MAX} characters or fewer`;
    const due = val(form, 'dueDate');
    if (!due) errors.dueDate = required;
    else if (!isRealDate(due)) errors.dueDate = 'Enter a valid date';
    const freq = val(form, 'frequency');
    if (!freq) {
      if (mode === 'bill') errors.frequency = required;
    } else if (!FREQUENCIES.includes(freq)) errors.frequency = 'Choose Once, Weekly, Monthly or Yearly';
    if (val(form, 'notes').length > NOTES_MAX) errors.notes = `Notes must be ${NOTES_MAX} characters or fewer`;
    const wanted = name.toLowerCase();
    const dup = wanted && bills.find((b) => String(b.name ?? '').trim().toLowerCase() === wanted);
    if (dup) notes.push(`You already have a bill named ${String(dup.name).trim()}`);
  }

  if (usesAccount) {
    if (isBlank(accountId)) errors.account = required;
    else {
      const acct = accounts.find((a) => String(a.id) === String(accountId));
      if (!acct) errors.account = 'Choose an account';
      else if (acct.archived) errors.account = 'This account is archived';
      else {
        // Same fallbacks as createBill (blank -> display currency) and payBill (missing -> LKR).
        const cur = (val(form, 'currency') || str(displayCurrency).trim() || 'LKR').toUpperCase();
        const acur = (str(acct.currency).trim() || 'LKR').toUpperCase();
        if (cur !== acur) errors.account = `This bill is in ${cur} but the account is ${acur}`;
      }
    }
  }

  return { ok: Object.keys(errors).length === 0, errors, notes };
}

const money = (form, name) => fromCents(toCents(val(form, name)));

function reference(form) {
  const acc = val(form, 'accountNo');
  return acc ? `Acc ${acc}` : '';
}

/** Payload for createTransaction (Expense), matching the old receipt scanner. */
export function toTransaction(form, { accountId, receiptUrl = '', receiptName = '' } = {}) {
  const notes = [val(form, 'merchant'), reference(form), val(form, 'notes')].filter(Boolean).join(' · ');
  const taxDeductible = form.fields.taxDeductible?.value === true;
  return {
    type: 'Expense',
    amount: money(form, 'amount'),
    date: val(form, 'date'),
    category: val(form, 'category'),
    notes,
    from_account_id: accountId || '',
    to_account_id: '',
    receipt_url: receiptUrl,
    receipt_name: receiptName,
    is_tax_deductible: taxDeductible,
    tax_category: taxDeductible ? val(form, 'taxCategory') : '',
  };
}

// Whole items only, then "…"; result is at most `budget` characters.
function lineItemSummary(items, budget) {
  if (!items.length || budget < 10) return '';
  let out = 'Items:';
  for (let i = 0; i < items.length; i++) {
    const piece = `${i ? ';' : ''} ${items[i].description} ${items[i].amount}`;
    if (out.length + piece.length + 1 > budget) return out === 'Items:' ? '' : out + '…';
    out += piece;
  }
  return out;
}

/** Payload for createBill. Never includes `paid`. */
export function toBill(form) {
  const items = (form.lineItems || []).filter((i) => i && i.description);
  const head = [reference(form), val(form, 'notes')].filter(Boolean).join(' · ').slice(0, NOTES_MAX);
  const notes = [head, lineItemSummary(items, NOTES_MAX - (head ? head.length + 3 : 0))].filter(Boolean).join(' · ');
  return {
    name: val(form, 'merchant'),
    amount: money(form, 'amount'),
    due_date: val(form, 'dueDate'),
    frequency: val(form, 'frequency') || 'Once',
    category: val(form, 'category'),
    notes,
    currency: val(form, 'currency').toUpperCase(),
  };
}

/** Payload for payBill(bill, payment). Date is the payment date (the form's `paidDate`), not the bill's date. */
export function toPayment(form, accountId) {
  return { amount: money(form, 'amount'), date: val(form, 'paidDate'), account_id: accountId };
}
