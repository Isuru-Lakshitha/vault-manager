// Works out whether a link should open Quick Add, and on which type.
// Used by the web app's home-screen shortcuts (/dashboard?action=quick-add&type=income)
// and the Android app's long-press shortcuts (vaultmanager://quick-add?type=income).
const OPEN_ACTIONS = new Set(['quick-add', 'paste-sms']);

/**
 * @param {string | undefined | null} link
 * @returns {{ open: boolean, type: 'Expense' | 'Income' }}
 */
export function parseQuickAddLink(link) {
  const closed = { open: false, type: 'Expense' };
  if (typeof link !== 'string' || !link) return closed;
  let url;
  try {
    url = new URL(link, 'https://app.invalid');
  } catch {
    return closed;
  }
  const params = url.searchParams;
  const isAppLink = url.protocol === 'vaultmanager:' &&
    (url.hostname === 'quick-add' || url.pathname.replace(/^\/+/, '') === 'quick-add');
  const open = isAppLink || OPEN_ACTIONS.has(params.get('action') || '') || params.get('add') === '1';
  if (!open) return closed;
  return { open: true, type: (params.get('type') || '').toLowerCase() === 'income' ? 'Income' : 'Expense' };
}
