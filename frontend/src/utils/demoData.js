import {
  createAccount, createTransaction, createBill, createGoal, createLoan,
  fetchAccounts, fetchTransactions, fetchBills, fetchGoals, fetchLoans,
  deleteTransaction, deleteBill, deleteGoal, deleteLoan, deleteAccount, invalidateCache,
} from './api';
import { demoRecords } from './demoRecords';

// Sample data for trying the app: in rupees, with everyday Sri Lankan payees.
// Field names must match what the pages read (goals: target_date, bills:
// frequency, loans: item_name + start_date, which the Firestore rules require).
export const DEMO_DATASET = {
  accounts: [
    { name: 'Commercial Bank Savings', type: 'Bank', balance: 185000, currency: 'LKR', is_demo: true },
    { name: 'HNB Current Account', type: 'Bank', balance: 420000, currency: 'LKR', is_demo: true },
    { name: 'Sampath Credit Card', type: 'Credit Card', balance: 38500, currency: 'LKR', is_demo: true },
    { name: 'Cash Wallet', type: 'Cash', balance: 12500, currency: 'LKR', is_demo: true },
    { name: 'Payoneer (USD)', type: 'Mobile Wallet', balance: 640, currency: 'USD', is_demo: true },
  ],
  bills: [
    { name: 'CEB Electricity', amount: 8400, category: 'Utilities', frequency: 'Monthly', due_date: getFutureDate(4), paid: false, currency: 'LKR', is_demo: true },
    { name: 'Dialog Fibre Internet', amount: 6990, category: 'Bills', frequency: 'Monthly', due_date: getFutureDate(11), paid: false, currency: 'LKR', is_demo: true },
    { name: 'Water Board', amount: 2150, category: 'Utilities', frequency: 'Monthly', due_date: getFutureDate(18), paid: false, currency: 'LKR', is_demo: true },
  ],
  goals: [
    { name: 'Emergency Fund', target_amount: 600000, current_amount: 240000, target_date: getFutureDate(365), currency: 'LKR', is_demo: true },
    { name: 'Ella Trip', target_amount: 90000, current_amount: 52000, target_date: getFutureDate(120), currency: 'LKR', is_demo: true },
  ],
  loans: [
    { item_name: 'Motorbike Loan', type: 'Personal Loan', principal_amount: 480000, annual_interest_rate: 14, monthly_payment: 18500, start_date: getPastDate(3), status: 'Active', currency: 'LKR', is_demo: true },
  ],
  transactions: [
    { type: 'Income', amount: 285000, category: 'Salary', notes: 'Monthly salary', date: getPastDate(2), is_demo: true },
    { type: 'Expense', amount: 65000, category: 'Rent', notes: 'House rent', date: getPastDate(3), is_demo: true },
    { type: 'Expense', amount: 12840, category: 'Food', notes: 'Keells Super groceries', date: getPastDate(3), is_demo: true },
    { type: 'Expense', amount: 1450, category: 'Transport', notes: 'PickMe ride to office', date: getPastDate(4), is_demo: true },
    { type: 'Expense', amount: 3200, category: 'Food', notes: 'Lunch with team', date: getPastDate(5), is_demo: true },
    { type: 'Expense', amount: 7500, category: 'Transport', notes: 'Fuel - Lanka IOC', date: getPastDate(6), is_demo: true },
    { type: 'Expense', amount: 2990, category: 'Bills', notes: 'Dialog mobile reload', date: getPastDate(7), is_demo: true },
    { type: 'Expense', amount: 9650, category: 'Food', notes: 'Cargills Food City', date: getPastDate(9), is_demo: true },
    { type: 'Expense', amount: 4800, category: 'Health', notes: 'Pharmacy - Healthguard', date: getPastDate(10), is_demo: true },
    { type: 'Expense', amount: 15400, category: 'Shopping', notes: 'Clothes - Odel', date: getPastDate(12), is_demo: true },
    { type: 'Expense', amount: 1890, category: 'Entertainment', notes: 'Movie tickets - Scope Cinemas', date: getPastDate(13), is_demo: true },
    { type: 'Expense', amount: 980, category: 'Transport', notes: 'PickMe ride home', date: getPastDate(14), is_demo: true },
    { type: 'Expense', amount: 11200, category: 'Food', notes: 'Keells Super groceries', date: getPastDate(17), is_demo: true },
    { type: 'Income', amount: 45000, category: 'Business', notes: 'Freelance design work', date: getPastDate(18), is_demo: true },
    { type: 'Expense', amount: 5600, category: 'Education', notes: 'Online course', date: getPastDate(21), is_demo: true },
  ],
};

function getPastDate(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getFutureDate(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const DEMO_PRIMARY = 'HNB Current Account';

/**
 * Adds the demo dataset alongside the user's data. Every record is tagged
 * is_demo, and demo transactions only ever touch demo accounts, so real
 * balances never change and removeDemoPortfolio() can take it all back out.
 */
export async function loadDemoPortfolio() {
  const createdAccMap = {};
  // Independent records are created side by side (much faster than one by one).
  const made = await Promise.allSettled(DEMO_DATASET.accounts.map(acc => createAccount(acc)));
  made.forEach((r, i) => { if (r.status === 'fulfilled' && r.value?.id) createdAccMap[DEMO_DATASET.accounts[i].name] = r.value.id; });
  if (made.some(r => r.status !== 'fulfilled' || !r.value?.id)) {
    // Never leave half a sample set behind (a retry would then add duplicates).
    await removeDemoPortfolio().catch(() => {});
    throw new Error('Could not create the demo accounts');
  }
  const demoAccountId = createdAccMap[DEMO_PRIMARY];

  await Promise.all([
    ...DEMO_DATASET.bills.map(bill => createBill(bill).catch(() => {})),
    ...DEMO_DATASET.goals.map(goal => createGoal(goal).catch(() => {})),
    ...DEMO_DATASET.loans.map(loan => createLoan(loan).catch(() => {})),
  ]);
  // Transactions change the same account's balance, so they stay in order.
  for (const tx of DEMO_DATASET.transactions) {
    await createTransaction({
      ...tx,
      from_account_id: tx.type === 'Income' ? '' : demoAccountId,
      to_account_id: tx.type === 'Income' ? demoAccountId : '',
    }).catch(() => {});
  }
  try { localStorage.setItem('vm_demo_loaded', 'true'); } catch { /* private mode */ }
  window.dispatchEvent(new Event('vm:data-changed'));
  return true;
}

/** Whether any demo record is present (used to offer removal). */
export async function hasDemoData() {
  const [accounts, transactions] = await Promise.all([fetchAccounts(), fetchTransactions()]);
  return demoRecords({ accounts, transactions }).total > 0;
}

/**
 * Removes every is_demo record. Transactions go first (each delete reverses
 * its balance change, which also repairs real accounts touched by older
 * versions of the demo), then bills, goals, loans and finally the accounts.
 * Returns what was removed and what had to be kept.
 */
export async function removeDemoPortfolio() {
  const [accounts, transactions, bills, goals, loans] = await Promise.all([
    fetchAccounts(), fetchTransactions(), fetchBills(), fetchGoals(), fetchLoans(),
  ]);
  const demo = demoRecords({ accounts, transactions, bills, goals, loans });
  const kept = [];
  let removed = 0;
  const run = async (items, del, label) => {
    for (const item of items) {
      try { await del(item.id); removed += 1; }
      catch (err) { kept.push(`${label} "${item.name || item.item_name || item.loan_name || item.notes || item.id}": ${err?.message || 'failed'}`); }
    }
  };
  await run(demo.transactions, deleteTransaction, 'Transaction');
  invalidateCache('transactions', 'accounts', 'analytics');
  await run(demo.bills, deleteBill, 'Bill');
  await run(demo.goals, deleteGoal, 'Goal');
  await run(demo.loans, deleteLoan, 'Loan');
  await run(demo.accounts, deleteAccount, 'Account');
  invalidateCache();
  try { localStorage.removeItem('vm_demo_loaded'); } catch { /* private mode */ }
  window.dispatchEvent(new Event('vm:data-changed'));
  return { removed, kept };
}
