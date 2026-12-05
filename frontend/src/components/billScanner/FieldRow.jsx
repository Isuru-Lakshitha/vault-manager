import React from 'react';

const pill = (bg, color) => ({
  display: 'inline-block', padding: '1px 8px', borderRadius: 999, fontSize: '0.68rem', fontWeight: 700,
  background: bg, color, marginLeft: 6, verticalAlign: 'middle',
});

/** ✓ for a sure read, amber "Check" otherwise, "AI · check" for AI values; nothing once the user edits. */
export function Badge({ field }) {
  if (!field || field.source === 'user' || String(field.value ?? '').trim() === '') return null;
  if (field.source === 'ai') return <span style={pill('rgba(251,191,36,0.16)', '#fbbf24')}>AI · check</span>;
  if (field.confidence === 'sure') {
    return <span role="img" aria-label="Read with confidence" title="Read with confidence" style={pill('rgba(74,222,128,0.15)', 'var(--mm-success, #4ade80)')}>✓</span>;
  }
  return <span style={pill('rgba(251,191,36,0.16)', '#fbbf24')}>Check</span>;
}

/**
 * One review field: label + badge, the control, an "AI read X · Use it" line and the error.
 * `children(props)` renders the control so selects and inputs share the same wrapper.
 */
export default function FieldRow({ name, label, field, error, badge = true, onUseAlt, children }) {
  const id = `bill-scan-${name}`;
  const invalid = !!error;
  const control = children({
    id,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? `${id}-error` : undefined,
    style: { width: '100%', ...(invalid ? { border: '1px solid var(--mm-danger, #f87171)', boxShadow: '0 0 0 1px var(--mm-danger, #f87171)' } : {}) },
  });
  return (
    <div data-field={name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <label htmlFor={id} style={{ fontSize: '0.75rem', color: 'var(--mm-text-3)' }}>
        {label}
        {badge && <Badge field={field} />}
      </label>
      {control}
      {field?.alt && (
        <div style={{ fontSize: '0.72rem', color: 'var(--mm-text-3)' }}>
          AI read {field.alt} ·{' '}
          <button type="button" className="btn btn-secondary" style={{ padding: '1px 8px', fontSize: '0.72rem' }} onClick={() => onUseAlt(name, field.alt)}>Use it</button>
        </div>
      )}
      {invalid && <div id={`${id}-error`} style={{ fontSize: '0.72rem', color: 'var(--mm-danger, #f87171)' }}>{error}</div>}
    </div>
  );
}
