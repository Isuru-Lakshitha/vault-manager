import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Camera, X } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from './Modal';
import ReviewFields from './billScanner/ReviewFields';
import AttachList from './billScanner/AttachList';
import { fetchAccounts, fetchBills, fetchTransactions, createTransaction, updateTransaction, createBill, payBill, saveReceipt } from '../utils/api';
import { readBillFile, checkBillFile } from '../utils/billText';
import { parseBill } from '../utils/billParser';
import { initialForm, mergeAi, validate, toTransaction, toBill, toPayment } from '../utils/billReview';
import { aiScanEnabled, requestAiScan } from '../utils/aiScan';
import { haptic, getCurrency } from '../utils/format';
import { todayYMD } from '../utils/dates';
import { toCents } from '../utils/money';

const READ_FAILED = 'Could not read this file. Try another photo or PDF, or enter the details yourself.';
// Messages billText writes for the user; anything else (raw pdf.js / canvas errors) gets READ_FAILED.
const FRIENDLY_READ = /^(This PDF|This photo|Image is too detailed|Choose a JPG)/;
const SAVE_AS = [['expense', 'Expense'], ['bill', 'Bill to pay'], ['billPaid', 'Bill already paid'], ['attach', 'Attach to a transaction']];
const AI_EXPLAINED = 'vm_ai_scan_explained';
const aiExplained = () => { try { return localStorage.getItem(AI_EXPLAINED) === '1'; } catch { return false; } };
const reasonOf = (e) => String(e?.message || 'unknown error').trim().replace(/[.\s]+$/, '');

export default function BillScannerModal({ isOpen, onClose, onReceiptProcessed }) {
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState('');
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState('');
  const [source, setSource] = useState('');
  const [lines, setLines] = useState([]);
  const [form, setForm] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [bills, setBills] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duplicate, setDuplicate] = useState('');
  const [saveError, setSaveError] = useState('');
  const [partial, setPartial] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [explainAi, setExplainAi] = useState(false);
  const fileRef = useRef(null);
  const savingRef = useRef(false);
  const generation = useRef(0);
  const fileInputRef = useRef(null);

  // On open and again after each file is read, so duplicate checks see current data.
  const loadData = () => {
    fetchAccounts().then((all) => {
      const open = (all || []).filter((a) => !a.archived);
      setAccounts(open);
      setAccountId((cur) => cur || (open[0] ? String(open[0].id) : ''));
    }).catch(() => {});
    fetchBills().then((b) => setBills(b || [])).catch(() => {});
    fetchTransactions().then((t) => setTransactions(t || [])).catch(() => {});
  };

  // Also drops any AI request in flight: its result is ignored once the generation changes.
  const clearOutcome = () => { setReviewed(false); setDuplicate(''); setSaveError(''); setAiMessage(''); setAiBusy(false); setExplainAi(false); };

  const startOver = () => {
    generation.current++;
    fileRef.current = null;
    setForm(null); setPreview(''); setFileName(''); setLines([]); setSource(''); setReadError(''); setReading(false); setPartial(''); setTransactionId('');
    clearOutcome();
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const token = generation;
    loadData();
    // Each opening starts fresh (no old bill, no finished "partly saved" state).
    return () => { token.current++; startOver(); };
  }, [isOpen]);

  const handleFile = async (file) => {
    if (!file) return;
    const problem = checkBillFile(file);
    if (problem) { setReadError(problem); return; }
    const gen = ++generation.current;
    startOverFields(file.name);
    fileRef.current = file;
    setReading(true);
    try {
      const read = await readBillFile(file);
      if (gen !== generation.current) return;
      setLines(read.lines || []);
      setSource(read.source);
      setPreview(read.previewDataUrl || '');
      setForm(initialForm(parseBill(read.lines || [], { source: read.source }), todayYMD()));
    } catch (e) {
      if (gen !== generation.current) return;
      setReadError(FRIENDLY_READ.test(e?.message || '') ? e.message : READ_FAILED);
      setForm(initialForm(parseBill([], {}), todayYMD()));
    } finally {
      if (gen === generation.current) { setReading(false); loadData(); }
    }
  };

  function startOverFields(name) {
    setFileName(name); setPreview(''); setLines([]); setSource(''); setReadError(''); setForm(null);
    clearOutcome();
  }

  const setField = (name, value) => {
    setDuplicate(''); setSaveError('');
    setForm((cur) => ({ ...cur, fields: { ...cur.fields, [name]: { ...(cur.fields[name] || { confidence: 'check' }), value, source: 'user' } } }));
  };
  const useAlt = (name, alt) => {
    setForm((cur) => {
      const { alt: _a, ...rest } = cur.fields[name];
      return { ...cur, fields: { ...cur.fields, [name]: { ...rest, value: alt, source: 'user' } } };
    });
  };
  // A tick given for one mode's fields does not cover another mode's fields.
  const setSaveAs = (mode) => { setForm((cur) => ({ ...cur, saveAs: mode })); setReviewed(false); setDuplicate(''); setSaveError(''); };

  const check = useMemo(() => (form ? validate(form, { accounts, bills, accountId, transactionId, displayCurrency: getCurrency() }) : { ok: false, errors: {}, notes: [] }), [form, accounts, bills, accountId, transactionId]);
  const mode = form?.saveAs;
  const done = !!partial;

  // The first tap explains what is sent; nothing leaves the device until Continue.
  const improveWithAi = () => {
    if (aiBusy) return;
    if (!aiExplained()) { setExplainAi(true); return; }
    runAi();
  };
  const continueAi = () => {
    try { localStorage.setItem(AI_EXPLAINED, '1'); } catch { /* private mode: asks again next time */ }
    setExplainAi(false);
    runAi();
  };

  const runAi = async () => {
    // A result that arrives after start over, another file or closing belongs to the old bill.
    const gen = generation.current;
    const current = () => gen === generation.current;
    setAiBusy(true); setAiMessage('');
    try {
      const result = await requestAiScan({ lines, source, previewDataUrl: preview, file: fileRef.current });
      if (!current()) return;
      if (!result || result.error) setAiMessage(result?.error || 'AI reading failed. Your details are unchanged.');
      else { setForm((cur) => (cur ? mergeAi(cur, result) : cur)); setReviewed(false); setAiMessage('AI suggestions added. Check the fields marked "AI · check".'); }
    } catch {
      if (current()) setAiMessage('AI reading failed. Your details are unchanged.');
    } finally { if (current()) setAiBusy(false); }
  };

  const finish = (message) => {
    toast.success(message);
    haptic();
    if (onReceiptProcessed) onReceiptProcessed();
    onClose();
  };

  const looksLikeDuplicate = (draft) => transactions.some((t) => t.date === draft.date && toCents(t.amount) === toCents(draft.amount)
    && String(t.notes || '').trim().toLowerCase() === draft.notes.trim().toLowerCase());

  const save = async (force = false) => {
    if (savingRef.current || done || !form || !reviewed || !check.ok) return;
    // After start over or closing, messages from this save belong to the old bill.
    const gen = generation.current;
    const current = () => gen === generation.current;
    savingRef.current = true; setSaving(true); setSaveError(''); setDuplicate('');
    try {
      if (mode === 'expense') {
        if (!force && looksLikeDuplicate(toTransaction(form, { accountId }))) { setDuplicate('This looks like a bill you already saved (same date, amount and name).'); return; }
        let receiptUrl = '';
        if (preview) {
          receiptUrl = `receipt:${await saveReceipt(preview)}`;
          if (!force && transactions.some((t) => t.receipt_url === receiptUrl)) { if (current()) setDuplicate('This bill is already saved on another transaction.'); return; }
        }
        await createTransaction(toTransaction(form, { accountId, receiptUrl, receiptName: receiptUrl ? fileName : '' }));
        finish('Expense saved');
      } else if (mode === 'bill') {
        // Bills don't show receipts (Bills page), so the image is not attached.
        await createBill(toBill(form));
        finish('Bill saved');
      } else if (mode === 'billPaid') {
        const bill = toBill(form);
        const ref = await createBill(bill);
        try {
          await payBill({ id: ref.id, ...bill }, toPayment(form, accountId));
        } catch (e) {
          if (current()) setPartial(`Bill saved, but the payment wasn't recorded: ${reasonOf(e)}. Open Bills to pay it.`);
          if (onReceiptProcessed) onReceiptProcessed();
          return;
        }
        finish('Bill saved and paid');
      } else if (mode === 'attach') {
        const tx = transactions.find((t) => String(t.id) === String(transactionId));
        if (!force && tx?.receipt_url) { setDuplicate('This transaction already has a receipt. Saving replaces it.'); return; }
        const receiptId = await saveReceipt(preview);
        await updateTransaction(transactionId, { receipt_url: `receipt:${receiptId}`, receipt_name: fileName });
        finish(`Bill attached to "${tx?.notes || tx?.category || 'transaction'}"`);
      }
    } catch (e) {
      if (current()) setSaveError(`Not saved: ${reasonOf(e)}.`);
    } finally {
      savingRef.current = false; setSaving(false);
    }
  };

  const text = lines.map((l) => l.text).join('\n');
  const box = { padding: '0.75rem', borderRadius: 10, fontSize: '0.8rem' };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Scan a bill">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <input ref={fileInputRef} type="file" accept="image/*,application/pdf" style={{ display: 'none' }}
          onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />

        {!form && !reading && (
          <button type="button" onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
            style={{ padding: '2rem 1.25rem', borderRadius: 16, border: '2px dashed rgba(129,140,248,0.3)', background: 'rgba(129,140,248,0.03)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, cursor: 'pointer', color: 'var(--text-primary)' }}>
            <Camera size={26} style={{ color: '#818cf8' }} />
            <span style={{ fontWeight: 700 }}>Choose a photo or PDF of the bill</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--mm-text-3)' }}>Read on this device. You check every detail before saving.</span>
          </button>
        )}
        {reading && <p role="status">Reading {fileName}…</p>}
        {readError && <div role="alert" style={{ ...box, background: 'rgba(248,113,113,0.1)', color: 'var(--mm-danger, #f87171)' }}>{readError}</div>}

        {form && (
          <>
            {preview && (
              <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#000', display: 'flex', justifyContent: 'center' }}>
                <img src={preview} alt={`Preview of ${fileName}`} style={{ maxWidth: '100%', maxHeight: 220, objectFit: 'contain' }} />
                {/* Not after a partial save: starting over there could save a second bill. */}
                {!done && (
                  <button type="button" aria-label="Choose another file" onClick={startOver} disabled={saving}
                    style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.7)', border: 'none', borderRadius: '50%', padding: 6, color: '#fff', cursor: 'pointer' }}>
                    <X size={16} />
                  </button>
                )}
              </div>
            )}
            {!preview && !done && (
              <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()} disabled={saving}>Choose another file</button>
            )}
            {source && <p data-testid="read-source" style={{ margin: 0, fontSize: '0.72rem', color: 'var(--mm-text-3)' }}>{source === 'pdf' ? 'Read from the PDF text' : 'Read with on-device text recognition'}</p>}

            <div role="radiogroup" aria-label="Save as" className="bill-scan-grid bill-scan-grid--choices">
              {SAVE_AS.map(([value, label]) => {
                const disabled = done || (value === 'attach' && !preview);
                return (
                  <label key={value} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.6rem', borderRadius: 8, fontSize: '0.78rem', fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, background: mode === value ? 'rgba(129,140,248,0.15)' : 'rgba(255,255,255,0.03)' }}>
                    <input type="radio" name="bill-scan-save-as" value={value} checked={mode === value} disabled={disabled} onChange={() => setSaveAs(value)} />
                    {label}
                  </label>
                );
              })}
            </div>

            {mode === 'attach'
              ? <AttachList transactions={transactions} selectedId={transactionId} onSelect={(id) => { setTransactionId(id); setSaveError(''); setDuplicate(''); }} error={check.errors.transaction} />
              : <ReviewFields form={form} mode={mode} errors={check.errors} accounts={accounts} accountId={accountId}
                  onAccount={(id) => { setAccountId(id); setSaveError(''); setDuplicate(''); }} onField={setField} onUseAlt={useAlt} />}

            {check.notes.map((n) => <p key={n} style={{ ...box, margin: 0, background: 'rgba(251,191,36,0.1)', color: '#fbbf24' }}>{n}</p>)}

            {mode !== 'attach' && form.lineItems.length > 0 && (
              <details>
                <summary>Line items ({form.lineItems.length})</summary>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: '0.8rem' }}>
                  {form.lineItems.map((i, n) => <li key={n}>{i.description}: {i.amount}</li>)}
                </ul>
              </details>
            )}
            {text && (
              <details>
                <summary>Text we read</summary>
                <pre style={{ whiteSpace: 'pre-wrap', fontSize: '0.72rem', maxHeight: 200, overflowY: 'auto' }}>{text}</pre>
              </details>
            )}

            {aiScanEnabled() && mode !== 'attach' && !done && (
              <div>
                <button type="button" className="btn btn-secondary" onClick={improveWithAi} disabled={aiBusy || saving || explainAi || (!text && !preview)}>
                  {aiBusy ? 'Asking AI…' : 'Improve with AI'}
                </button>
                {explainAi && (
                  <div role="group" aria-label="About AI reading" style={{ ...box, marginTop: 8, background: 'rgba(129,140,248,0.08)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span>This sends this bill (image or PDF) to Anthropic (Claude) to read it. It isn't stored.</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-primary" onClick={continueAi}>Continue</button>
                      <button type="button" className="btn btn-secondary" onClick={() => setExplainAi(false)}>Cancel</button>
                    </div>
                  </div>
                )}
                {aiMessage && <p role="status" style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--mm-text-3)' }}>{aiMessage}</p>}
              </div>
            )}

            {duplicate && (
              <div role="alert" style={{ ...box, background: 'rgba(251,191,36,0.1)', color: '#fbbf24', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span>{duplicate}</span>
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => save(true)} disabled={saving}>{mode === 'attach' ? 'Replace receipt' : 'Save anyway'}</button>
                  {preview && mode !== 'attach' && <button type="button" className="btn btn-secondary" onClick={() => setSaveAs('attach')} disabled={saving}>Attach instead</button>}
                </span>
              </div>
            )}
            {saveError && <div role="alert" style={{ ...box, background: 'rgba(248,113,113,0.1)', color: 'var(--mm-danger, #f87171)' }}>{saveError}</div>}

            {done ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div role="alert" style={{ ...box, background: 'rgba(251,191,36,0.1)', color: '#fbbf24' }}>{partial}</div>
                <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
              </div>
            ) : (
              <>
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.8rem' }}>
                  <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                  I checked these details against the bill.
                </label>
                <button type="button" className="btn btn-primary" onClick={() => save(false)} disabled={!reviewed || saving || aiBusy || !check.ok}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
