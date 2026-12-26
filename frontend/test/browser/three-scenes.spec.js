import { test, expect } from '@playwright/test';

// The Three.js scenes (sign-in vault, Dashboard vault, Analytics bars)
// render, or fall back cleanly where WebGL isn't available, with no errors.
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/DevTools|\[vite\]|favicon|WebGL|GPU stall/i.test(m.text())) errors.push(m.text()); });
  return errors;
};
const settled = (loc) => expect.poll(async () => loc.getAttribute('data-status'), { timeout: 15000 }).toMatch(/ready|unsupported/);

test.beforeEach(async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.003, date: '2026-10-21' }] }));
});

test('sign-in vault loads on wide screens and the form still works', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'brand panel (and the 3D vault) is hidden on phones');
  const errors = watch(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/test/browser/login');
  const stage = page.locator('.login-vault');
  await settled(stage);
  await expect(page.getByRole('button', { name: /sign in/i }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

const isEngine = (url) => /DashboardVaultScene|\/three(\.module|\.core)?(-[\w-]+)?\.js/.test(url);
async function seedAndOpenDashboard(page) {
  await page.goto('/test/browser/accounts');
  await page.evaluate(async () => {
    const api = window.__vmApi;
    const now = new Date();
    for (let k = 0; k < 3; k++) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 10).toISOString().slice(0, 10);
      await api.createTransaction({ type: 'Income', amount: 4000 + k * 100, category: 'Salary', notes: 'Salary', date: d, to_account_id: 'bank' });
      await api.createTransaction({ type: 'Expense', amount: 1500 + k * 200, category: 'Rent', notes: 'Rent', date: d, from_account_id: 'bank' });
    }
    api.invalidateCache();
  });
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.locator('.dash-nw-value')).toBeVisible();
}

test('Dashboard vault and Analytics bars render with real data', async ({ page }, info) => {
  const errors = watch(page);
  await seedAndOpenDashboard(page);
  const vault = page.locator('.dash-vault');
  await expect(vault).toBeVisible();
  await expect.poll(() => vault.getAttribute('data-status'), { timeout: 15000 }).toMatch(info.project.name === 'mobile' ? /^picture$/ : /ready|unsupported/);
  // The picture opens to show the real split: mostly assets, plus the small card debt.
  await expect(vault).toHaveClass(/is-open/);
  await expect(vault.locator('.dash-vault-coin[src*="coinGreen"]')).toHaveCount(13);
  await expect(vault.locator('.dash-vault-coin[src*="coinRed"]')).toHaveCount(1);
  await page.getByRole('link', { name: 'Analytics', exact: true }).click();
  await settled(page.locator('.an3d-stage.three-stage'));
  await expect(page.locator('.an3d-card .sr-only li')).toHaveCount(3); // text version for screen readers
  expect(errors).toEqual([]);
});

for (const [name, setup] of Object.entries({
  'a large phone (430px)': (page) => page.setViewportSize({ width: 430, height: 932 }),
  'reduced motion on a wide screen': async (page) => { await page.setViewportSize({ width: 1280, height: 800 }); await page.emulateMedia({ reducedMotion: 'reduce' }); },
})) {
  test(`${name} gets the vault picture and never downloads the 3D engine`, async ({ page }) => {
    const engine = [];
    page.on('request', (r) => { if (isEngine(r.url())) engine.push(r.url()); });
    await setup(page);
    await seedAndOpenDashboard(page);
    const vault = page.locator('.dash-vault');
    await expect(vault).toHaveAttribute('data-status', 'picture');
    await expect(vault.locator('.dash-vault-door.is-open')).toHaveCSS('opacity', '1');
    await expect(vault.locator('.dash-vault-coin').first()).toHaveCSS('opacity', '1');
    await page.waitForTimeout(3000); // past the idle timeout that would start the 3D
    // Still the picture: a broken gate would say ready or unsupported by now.
    await expect(vault).toHaveAttribute('data-status', 'picture');
    expect(engine).toEqual([]);
  });
}
