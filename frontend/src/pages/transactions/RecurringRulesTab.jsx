import { useNavigate } from 'react-router-dom';
import { Repeat, Trash2 } from 'lucide-react';
import getCategoryEmoji from '../../utils/categoryEmoji';
import { formatCurrency } from '../../utils/format';
import { todayYMD, toYMD } from '../../utils/dates';
import { isRulePausedNow, isRulePausedInMonth, activeResumeMonth, formatResumeMonth, validResumeMonth } from '../../utils/recurringDue';
import { TYPE_COLOR } from './constants';

// Transactions → "Recurring Rules" tab: rule list and the next-30-days timeline.
export default function RecurringRulesTab({ rules, onDelete }) {
  const navigate = useNavigate();
  return (
    <div className="hud-panel" style={{ padding:'1.1rem' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', flexWrap:'wrap', gap:'0.75rem' }}>
        <div>
          <div style={{ fontWeight:700, fontSize:'var(--fs-lg)', color:'var(--text-primary)' }}>
            Monthly Reminders & Recurring Rules ({rules.length})
          </div>
          <div style={{ fontSize:'var(--fs-sm)', color:'var(--text-muted)', marginTop:2 }}>
            Synced with Recurring & Monthly Reminders (fixed days, flexible windows, variable estimates)
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => navigate('/recurring')}
          style={{ fontSize:'var(--fs-sm)', padding:'0.45rem 0.85rem' }}
        >
          Open Recurring & Reminders →
        </button>
      </div>
      {rules.length === 0 ? (
        <div style={{ textAlign:'center', padding:'3rem', color:'var(--text-muted)', fontSize:'var(--fs-sm)' }}>
          <Repeat size={36} style={{ opacity:0.2, marginBottom:'1rem' }}/><br/>
          NO RECURRING RULES YET. ADD A TRANSACTION AND ENABLE &quot;SET AS RECURRING&quot;.
        </div>
      ) : (
        <>
          <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem' }}>
            {rules.map(rule => {
              const currentMonth = todayYMD().slice(0, 7);
              const isPaidThisMonth = rule.last_applied_month === currentMonth;
              const isFlexible = rule.schedule_mode === 'flexible' || !rule.day_of_month;
              const scheduleLabel = isFlexible
                ? `Flexible (${rule.flexible_window || 'Anytime this month'})`
                : `Every month on day ${rule.day_of_month || 1}`;
              const displayAmt = Number(rule.avg_amount || rule.amount || 0);
              return (
                <div key={rule.id} style={{ display:'flex', alignItems:'center', padding:'0.875rem 1rem', background:'rgba(255,255,255,0.02)', borderRadius:'var(--r-sm)', border:'1px solid rgba(255,255,255,0.06)', gap:'0.875rem', flexWrap:'wrap' }}>
                  <span style={{ fontSize:'var(--fs-2xl)', flexShrink:0 }}>{getCategoryEmoji(rule.category)}</span>
                  <div style={{ flex:1, minWidth:180 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', flexWrap:'wrap' }}>
                      <span style={{ fontWeight:600, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{rule.name || rule.category || rule.type}</span>
                      {isRulePausedNow(rule) ? (
                        <span style={{ fontSize:'var(--fs-xs)', padding:'0.12rem 0.45rem', borderRadius:999, background:'rgba(148,163,184,0.12)', color:'#94a3b8', fontWeight:600 }}>{activeResumeMonth(rule) ? `Paused · resumes ${formatResumeMonth(activeResumeMonth(rule))}` : 'Paused'}</span>
                      ) : isPaidThisMonth ? (
                        <span style={{ fontSize:'var(--fs-xs)', padding:'0.12rem 0.45rem', borderRadius:999, background:'rgba(74,222,128,0.12)', color:'var(--mm-success)', fontWeight:600 }}>✓ Paid this month</span>
                      ) : (
                        <span style={{ fontSize:'var(--fs-xs)', padding:'0.12rem 0.45rem', borderRadius:999, background:'rgba(251,191,36,0.12)', color:'var(--mm-warning)', fontWeight:600 }}>Due this month</span>
                      )}
                    </div>
                    <div className="text-muted" style={{ fontSize:'var(--fs-sm)', marginTop:2 }}>
                      {scheduleLabel} · {rule.type}{rule.is_variable ? ' · Variable Est.' : ''}
                    </div>
                  </div>
                  <div style={{ fontWeight:700, fontSize:'var(--fs-lg)', color:TYPE_COLOR[rule.type]||'var(--mm-text-2)', flexShrink:0 }}>
                    {rule.type==='Income'?'+':'-'}{rule.is_variable ? '~' : ''}{formatCurrency(displayAmt)}
                  </div>
                  <button className="icon-btn" aria-label="Delete recurring rule" style={{ color:'var(--danger)' }} onClick={() => onDelete(rule.id)}><Trash2 size={15}/></button>
                </div>
              );
            })}
          </div>

          {/* Upcoming 30-day timeline */}
          <div style={{ marginTop:'1.5rem' }}>
            <h3 style={{ margin:'0 0 1rem', fontSize:'var(--fs-sm)', letterSpacing:'2px', color:'var(--text-muted)' }}>UPCOMING — NEXT 30 DAYS</h3>
            {(() => {
              const today = new Date(); today.setHours(0,0,0,0);
              const currentMonth = todayYMD().slice(0, 7);
              const upcoming = [];
              rules.forEach(rule => {
                if (rule.paused && !validResumeMonth(rule.resume_month)) return; // paused with no end date
                const isFlexible = rule.schedule_mode === 'flexible' || !rule.day_of_month;
                if (isFlexible) {
                  if (!isRulePausedInMonth(rule, currentMonth) && rule.last_applied_month !== currentMonth) {
                    upcoming.push({ ...rule, fireDate: today, diffDays: 0, isFlexible: true });
                  }
                  return;
                }
                const day = rule.day_of_month || 1;
                for (let mOffset = 0; mOffset <= 1; mOffset++) {
                  if (mOffset === 0 && rule.last_applied_month === currentMonth) continue;
                  const d = new Date(today.getFullYear(), today.getMonth() + mOffset, day);
                  if (isRulePausedInMonth(rule, toYMD(d).slice(0, 7))) continue;
                  const diffDays = Math.ceil((d - today) / (1000*60*60*24));
                  if (diffDays >= 0 && diffDays <= 30) {
                    upcoming.push({ ...rule, fireDate: d, diffDays, isFlexible: false });
                  }
                }
              });
              upcoming.sort((a,b) => a.fireDate - b.fireDate);
              if (upcoming.length === 0) return <p style={{ color:'var(--text-muted)', fontSize:'var(--fs-sm)' }}>No pending recurring transactions in the next 30 days.</p>;
              return (
                <div style={{ display:'flex', flexDirection:'column', gap:'0.4rem' }}>
                  {upcoming.map((item, i) => {
                    const col = item.type==='Income' ? '#4ade80' : item.type==='Expense' ? '#f87171' : '#a78bfa';
                    const displayAmt = Number(item.avg_amount || item.amount || 0);
                    return (
                      <div key={`${item.id}-${i}`}
                        style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'0.6rem 0.875rem', background:`${col}08`, border:`1px solid ${col}22`, borderLeft:`3px solid ${col}`, borderRadius:'var(--r-sm)' }}>
                        <div style={{ minWidth:56, textAlign:'center' }}>
                          <div style={{ fontSize:'var(--fs-xs)', color:'var(--text-muted)' }}>
                            {item.isFlexible ? 'FLEXIBLE' : item.diffDays === 0 ? 'TODAY' : `in ${item.diffDays}d`}
                          </div>
                          <div style={{ fontSize:'var(--fs-sm)', fontWeight:700, color:col }}>
                            {item.isFlexible ? 'This Mo' : item.fireDate.toLocaleDateString('en-US',{month:'short',day:'numeric'})}
                          </div>
                        </div>
                        <span style={{ fontSize:'var(--fs-xl)' }}>{getCategoryEmoji(item.category)}</span>
                        <div style={{ flex:1 }}>
                          <div style={{ fontWeight:600, fontSize:'var(--fs-md)' }}>{item.name || item.category || item.type}</div>
                          <div style={{ fontSize:'var(--fs-xs)', color:'var(--text-muted)' }}>{item.notes || item.type}</div>
                        </div>
                        <div style={{ fontWeight:700, color:col }}>
                          {item.type==='Income'?'+':'-'}{item.is_variable ? '~' : ''}{formatCurrency(displayAmt)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </>
      )}
    </div>
  );
}
