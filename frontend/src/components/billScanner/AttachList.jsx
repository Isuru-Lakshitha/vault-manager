import React from 'react';
import { formatCurrency } from '../../utils/format';

/** Recent transactions as radios, for "Attach to a transaction". */
export default function AttachList({ transactions, selectedId, onSelect, error }) {
  if (!transactions.length) return <p style={{ color: 'var(--mm-text-3)', fontSize: '0.8rem' }}>No transactions yet to attach this bill to.</p>;
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
      <legend style={{ fontSize: '0.75rem', color: 'var(--mm-text-2)', marginBottom: 6 }}>Choose a recent transaction</legend>
      <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {transactions.slice(0, 50).map((tx) => {
          const selected = String(selectedId) === String(tx.id);
          const label = tx.notes || tx.category || 'Transaction';
          return (
            <label key={tx.id} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '0.55rem 0.75rem', borderRadius: 8, cursor: 'pointer',
              background: selected ? 'rgba(129,140,248,0.18)' : 'rgba(255,255,255,0.02)',
              border: `1px solid ${selected ? '#818cf8' : 'rgba(255,255,255,0.06)'}`,
            }}>
              <input type="radio" name="bill-scan-attach" checked={selected} onChange={() => onSelect(tx.id)} aria-label={`${label}, ${tx.date}`} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--mm-text-3)' }}>{tx.date} · {tx.category}{tx.receipt_url ? ' · has a receipt' : ''}</span>
              </span>
              <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>{formatCurrency(tx.amount)}</span>
            </label>
          );
        })}
      </div>
      {error && <div style={{ fontSize: '0.72rem', color: 'var(--mm-danger, #f87171)', marginTop: 4 }}>{error}</div>}
    </fieldset>
  );
}
