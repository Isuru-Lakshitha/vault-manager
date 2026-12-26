import { test, expect } from '@playwright/test';

// Layout and motion promises: content first, calm entrances, nothing cut off.
const go = (page, name) => page.evaluate((q) => {
  history.pushState({}, '', `/test/browser/shell?page=${q}`);
  dispatchEvent(new PopStateEvent('popstate'));
}, name);

const seed = async (page, { big = false } = {}) => {
  await page.route('https://api.frankfurter.dev/**', (r) => r.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.003, date: '2026-10-21' }] }));
  await page.addInitScript(() => { localStorage.setItem('vm_currency', 'LKR'); localStorage.setItem('vm_getting_started_hidden', '1'); });
  await page.goto('/test/browser/shell?page=accounts');
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.evaluate(async (withBig) => {
    await (await import('/src/utils/demoData.js')).loadDemoPortfolio();
    const api = await import('/src/utils/api.js');
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    await api.createBudget({ category: 'Food', amount: 40000, month });
    if (withBig) {
      const [account] = await api.fetchAccounts();
      await api.createTransaction({ type: 'Expense', category: 'Food', amount: 12345678.9, date: `${month}-01`, from_account_id: account.id, notes: 'big' });
    }
    api.invalidateCache();
  }, big);
};

for (const [name, size] of Object.entries({ phone: { width: 390, height: 844 }, computer: { width: 1440, height: 900 } })) {
  test(`${name}: the first transaction is on the first screen and charts start folded`, async ({ page }) => {
    await page.setViewportSize(size);
    await seed(page);
    await go(page, 'transactions');
    const row = page.locator('[data-tx-row]').first();
    await expect(row).toBeVisible();
    expect((await row.boundingBox()).y).toBeLessThan(size.height - 100);
    const toggle = page.getByRole('button', { name: 'Insights', exact: true });
    const panel = page.getByLabel('Transaction insights');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toBeHidden();
    await toggle.click();
    await expect(panel).toBeVisible();
    // The choice is remembered the next time the page opens.
    await go(page, 'budgets');
    await go(page, 'transactions');
    await expect(panel).toBeVisible();
    await toggle.click();
    await expect(panel).toBeHidden();
  });
}

test('Budgets: carry over and tune live in the More menu and still work', async ({ page }) => {
  await seed(page);
  await go(page, 'budgets');
  const more = page.locator('.page-actions summary', { hasText: 'More' });
  await expect(page.getByRole('button', { name: 'Carry over last month' })).toBeHidden();
  await more.click();
  await expect(page.getByRole('button', { name: 'Carry over last month' })).toBeVisible();
  const before = await page.evaluate(async () => (await (await import('/src/utils/api.js')).fetchBudgets()).map((b) => b.amount));
  await page.evaluate(async () => {
    const api = await import('/src/utils/api.js');
    const [b] = await api.fetchBudgets();
    await api.updateBudget(b.id, { ...b, amount: b.amount * 3 });
    api.invalidateCache();
  });
  await go(page, 'accounts');
  await go(page, 'budgets');
  await more.click();
  await page.getByRole('button', { name: 'Tune to 3-month average' }).click();
  await expect.poll(async () => page.evaluate(async () => {
    const api = await import('/src/utils/api.js');
    api.invalidateCache();
    return (await api.fetchBudgets())[0].amount;
  })).toBeLessThan(before[0] * 3);
});

test('a small phone shows eight-figure amounts in full', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await seed(page, { big: true });
  for (const [name, selector, count] of [['analytics', '.an-kpi-value', 4], ['transactions', '.stat-card .monthly-strip-value', 4]]) {
    await go(page, name);
    await expect(page.locator(selector)).toHaveCount(count);
    await expect(page.locator(selector).filter({ hasText: /12,\d{3},\d{3}\.\d{2}/ }).first()).toBeVisible();
    expect(await page.locator(selector).evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent))).toEqual([]);
  }
  // Totals are two by two.
  await go(page, 'analytics');
  await expect(page.locator('.an-kpi')).toHaveCount(4);
  const tops = await page.locator('.an-kpi').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(2);
});

test('pages arrive in about 0.2s with no blur', async ({ page }) => {
  await seed(page);
  // Record every CSS animation in the page area as it starts, so none is missed.
  await page.evaluate(() => {
    window.__started = [];
    document.addEventListener('animationstart', (e) => {
      if (!e.target.closest('.main-content') || e.target.closest('.dash-vault')) return;
      for (const a of e.target.getAnimations()) {
        const { endTime, iterations } = a.effect.getComputedTiming();
        window.__started.push({ name: a.animationName, end: endTime, loops: iterations === Infinity, blur: a.effect.getKeyframes().some((k) => k.filter && k.filter !== 'none') });
      }
    }, true);
  });
  for (const [path, heading] of [['budgets', 'Budgets'], ['accounts', 'Accounts'], ['analytics', 'Analytics'], ['transactions', 'Transactions'], ['dashboard', 'Dashboard']]) {
    await page.evaluate(() => { window.__started = []; });
    await go(page, path);
    await expect(page.locator('main.main-content').getByRole('heading', { name: heading, exact: true, level: 1 })).toBeVisible();
    await page.waitForTimeout(500);
    const started = await page.evaluate(() => window.__started);
    expect(started.some((a) => a.name === 'mm-settle'), `${path} animates in`).toBe(true);
    // Loops are loading shimmers and the background glow, not entrances.
    expect(started.filter((a) => a.blur || (!a.loops && typeof a.end === 'number' && a.end > 260)), path).toEqual([]);
  }
});

test('Budgets: carry over copies last month from the menu', async ({ page }) => {
  await seed(page);
  const lastMonth = await page.evaluate(async () => {
    const api = await import('/src/utils/api.js');
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    // Demo data never spends on Gifts, so the whole limit is unspent on any date.
    await api.createBudget({ category: 'Gifts', amount: 7000, month });
    api.invalidateCache();
    return month;
  });
  await go(page, 'budgets');
  await page.locator('.page-actions summary', { hasText: 'More' }).click();
  await page.getByRole('button', { name: 'Carry over last month' }).click();
  await expect.poll(() => page.evaluate(async (old) => {
    const api = await import('/src/utils/api.js');
    api.invalidateCache();
    return (await api.fetchBudgets()).filter((b) => b.category === 'Gifts' && b.month !== old).map((b) => b.amount);
  }, lastMonth)).toEqual([14000]); // 7,000 limit + 7,000 unspent, which rolls over by default
});

test('the whole search box and month picker respond to a tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await go(page, 'transactions');
  const box = await page.locator('.tx-search').boundingBox();
  await page.mouse.click(box.x + 14, box.y + 4);
  await expect(page.getByLabel('Search transactions')).toBeFocused();
  await go(page, 'analytics');
  await expect(page.getByLabel('Month', { exact: true })).toBeVisible();
  const [outer, inner] = [await page.locator('.an-month').boundingBox(), await page.getByLabel('Month', { exact: true }).boundingBox()];
  expect(outer.height - inner.height).toBeLessThanOrEqual(2);
});

test('on a computer the page name shows once, and moves to the top bar on scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await seed(page);
  await go(page, 'transactions');
  await expect(page.locator('[data-tx-row]').first()).toBeVisible();
  const barTitle = page.locator('.shell-crumb h2');
  await expect(barTitle).toBeHidden();
  await page.locator('main.main-content').evaluate((el) => el.scrollTo(0, 400));
  await expect(barTitle).toBeVisible();
});
