import React from 'react';
import FieldRow from './FieldRow';
import { FREQUENCIES } from '../../utils/billReview';

const TAX_CATEGORIES = ['Business', 'Medical', 'Charity', 'Education', 'Home Office', 'Work Supplies'];

const row = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' };

/** The editable fields for one "Save as" mode (not used for attach). */
export default function ReviewFields({ form, mode, errors, accounts, accountId, onAccount, onField, onUseAlt }) {
  const f = form.fields;
  const isBill = mode === 'bill' || mode === 'billPaid';
  const usesAccount = mode === 'expense' || mode === 'billPaid';
  const text = (name, label, extra = {}) => (
    <FieldRow name={name} label={label} field={f[name]} error={errors[name]} onUseAlt={onUseAlt} badge={extra.badge !== false}>
      {(p) => (
        <input {...p} type={extra.type || 'text'} inputMode={extra.inputMode} maxLength={extra.maxLength}
          value={f[name]?.value ?? ''} onChange={(e) => onField(name, e.target.value)} />
      )}
    </FieldRow>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {text('merchant', isBill ? 'Name' : 'Merchant', { maxLength: 100 })}
      <div style={row}>
        {text('amount', `Amount${f.currency?.value ? ` (${f.currency.value})` : ''}`, { inputMode: 'decimal' })}
        {text('currency', 'Currency', { maxLength: 3 })}
      </div>
      <div style={row}>
        {isBill && text('dueDate', 'Due date', { type: 'date' })}
        {mode !== 'bill' && text('date', mode === 'billPaid' ? 'Payment date' : 'Date', { type: 'date' })}
        {isBill && (
          <FieldRow name="frequency" label="Repeats" field={f.frequency} error={errors.frequency} badge={false} onUseAlt={onUseAlt}>
            {(p) => (
              <select {...p} value={f.frequency?.value || 'Once'} onChange={(e) => onField('frequency', e.target.value)}>
                {FREQUENCIES.map((q) => <option key={q} value={q}>{q}</option>)}
              </select>
            )}
          </FieldRow>
        )}
      </div>
      <div style={row}>
        {usesAccount && (
          <FieldRow name="account" label="Account" error={errors.account} badge={false} onUseAlt={onUseAlt}>
            {(p) => (
              <select {...p} value={accountId} onChange={(e) => onAccount(e.target.value)}>
                <option value="">Choose an account</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.currency ? ` (${a.currency})` : ''}</option>)}
              </select>
            )}
          </FieldRow>
        )}
        {text('category', 'Category', { maxLength: 60 })}
      </div>
      {text('accountNo', 'Account / reference no.', { maxLength: 40 })}
      {text('notes', 'Notes', { badge: false, maxLength: 500 })}
      {mode === 'expense' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--mm-text-2)' }}>
            <input type="checkbox" checked={f.taxDeductible?.value === true} onChange={(e) => {
              onField('taxDeductible', e.target.checked);
              if (e.target.checked && !f.taxCategory?.value) onField('taxCategory', TAX_CATEGORIES[0]);
            }} />
            Tax deductible
          </label>
          {f.taxDeductible?.value === true && (
            <select aria-label="Tax category" value={f.taxCategory?.value || TAX_CATEGORIES[0]} onChange={(e) => onField('taxCategory', e.target.value)} style={{ width: 'auto' }}>
              {TAX_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
      )}
    </div>
  );
}
