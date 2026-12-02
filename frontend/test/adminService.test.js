import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
    clear: () => storage.clear(),
    key: index => [...storage.keys()][index],
    get length() { return storage.size; }
  },
  configurable: true
});

const dispatchedEvents = [];
globalThis.window = {
  dispatchEvent: (e) => dispatchedEvents.push(e),
  location: { reload: () => {} }
};
globalThis.CustomEvent = class {
  constructor(type, init) {
    this.type = type;
    this.detail = init?.detail;
  }
};
Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  configurable: true
});

const firestoreDocs = new Map();
const testAuth = { currentUser: { email: 'isuru@moneymanager.app', uid: 'admin_uid' } };

const adminAdapter = {
  db: {},
  auth: testAuth,
  doc: (_, ...parts) => ({ path: parts.join('/') }),
  collection: (_, ...parts) => ({ path: parts.join('/') }),
  getDoc: async ref => ({
    exists: () => firestoreDocs.has(ref.path),
    data: () => structuredClone(firestoreDocs.get(ref.path))
  }),
  getDocs: async ref => {
    const basePath = ref.path;
    let docs = [...firestoreDocs.entries()]
      .filter(([k]) => k.startsWith(basePath + '/'))
      .map(([k, v]) => ({ id: k.split('/').pop(), data: () => structuredClone(v) }));
    if (typeof ref.limit === 'number') docs = docs.slice(0, ref.limit);
    return { docs, empty: docs.length === 0 };
  },
  setDoc: async (ref, data, options) => {
    if (options?.merge && firestoreDocs.has(ref.path)) {
      firestoreDocs.set(ref.path, { ...firestoreDocs.get(ref.path), ...structuredClone(data) });
    } else {
      firestoreDocs.set(ref.path, structuredClone(data));
    }
  },
  updateDoc: async (ref, data) => {
    if (!firestoreDocs.has(ref.path)) throw new Error('Not found');
    firestoreDocs.set(ref.path, { ...firestoreDocs.get(ref.path), ...structuredClone(data) });
  },
  deleteDoc: async ref => {
    firestoreDocs.delete(ref.path);
  },
  onSnapshot: () => () => {},
  // All-or-nothing like Firestore: a failing commit applies none of its writes.
  writeBatch: () => {
    const ops = [];
    return {
      set: (ref, data) => ops.push(() => firestoreDocs.set(ref.path, structuredClone(data))),
      update: (ref, data) => ops.push(() => {
        if (!firestoreDocs.has(ref.path)) throw new Error('Not found');
        firestoreDocs.set(ref.path, { ...firestoreDocs.get(ref.path), ...structuredClone(data) });
      }),
      delete: ref => ops.push(() => firestoreDocs.delete(ref.path)),
      commit: async () => {
        if (adminAdapter.failNextCommit) { adminAdapter.failNextCommit = false; throw new Error('permission-denied'); }
        const before = new Map(firestoreDocs);
        try { ops.forEach(op => op()); } catch (err) { firestoreDocs.clear(); before.forEach((v, k) => firestoreDocs.set(k, v)); throw err; }
      }
    };
  },
  serverTimestamp: () => new Date().toISOString(),
  query: (collRef, ...constraints) => {
    const out = { ...collRef };
    for (const c of constraints) {
      if (c?.type === 'limit') out.limit = c.n;
      if (c?.type === 'orderBy') out.orderBy = c;
    }
    return out;
  },
  orderBy: (field, dir = 'asc') => ({ type: 'orderBy', field, dir }),
  limit: (n) => ({ type: 'limit', n })
};

globalThis.__adminTest = adminAdapter;

const modules = {
  './firebase': `export const { db, auth } = globalThis.__adminTest;`,
  'firebase/firestore': `export const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, onSnapshot, serverTimestamp, query, orderBy, limit, writeBatch } = globalThis.__adminTest;`,
  './api': `
    export const fetchAccounts = async () => [];
    export const fetchTransactions = async () => [];
    export const fetchBudgets = async () => [];
    export const fetchGoals = async () => [];
    export const fetchLoans = async () => [];
    export const fetchBills = async () => [];
    export const fetchInvestments = async () => [];
  `,
  './dates': `export const todayYMD = () => '2026-10-31';`
};

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/utils/adminService.js') && modules[specifier]) {
      return { url: 'data:text/javascript,' + encodeURIComponent(modules[specifier]), shortCircuit: true };
    }
    return next(specifier, context);
  }
});

const admin = await import('../src/utils/adminService.js');
hooks.deregister();

// Admin is an `admin: true` custom claim on the ID token, not an email.
const tokenUser = (uid, email, claims = {}) => ({ uid, email, getIdTokenResult: async () => ({ claims }) });

beforeEach(async () => {
  storage.clear();
  firestoreDocs.clear();
  dispatchedEvents.length = 0;
  testAuth.currentUser = tokenUser('admin_uid', 'isuru@moneymanager.app', { admin: true });
  await admin.loadAdminClaim(testAuth.currentUser);
});

test('isSuperAdmin follows the admin claim, never the email address', async () => {
  assert.equal(admin.isSuperAdmin(testAuth.currentUser), true);
  const sameEmailNoClaim = tokenUser('new_uid', 'isuru@moneymanager.app');
  await admin.loadAdminClaim(sameEmailNoClaim);
  assert.equal(admin.isSuperAdmin(sameEmailNoClaim), false, 'a re-registered admin email must not be admin');
  const other = tokenUser('other_uid', 'other@example.com', { admin: true });
  assert.equal(admin.isSuperAdmin(other), false, 'unknown until the claim is loaded');
  await admin.loadAdminClaim(other);
  assert.equal(admin.isSuperAdmin(other), true);
  assert.equal(admin.isSuperAdmin(null), false);
});

test('loadAdminClaim with forceRefresh sees a claim set after sign-in', async () => {
  // The cached token has no claim; only a refreshed token carries the new one.
  const user = {
    uid: 'late_admin', email: 'late@example.com',
    getIdTokenResult: async (force) => ({ claims: force ? { admin: true } : {} }),
  };
  assert.equal(await admin.loadAdminClaim(user), false);
  assert.equal(admin.isSuperAdmin(user), false);
  assert.equal(await admin.loadAdminClaim(user, { forceRefresh: true }), true);
  assert.equal(admin.isSuperAdmin(user), true);
});

test('the admin answer is remembered so the next start needs no wait', async () => {
  const user = { uid: 'hint_admin', email: 'h@example.com', getIdTokenResult: async () => ({ claims: { admin: true } }) };
  assert.equal(admin.adminClaimKnown(user), false);
  await admin.loadAdminClaim(user);
  assert.equal(admin.adminClaimKnown(user), true);
  assert.equal(storage.get('vm_admin_hint_hint_admin'), '1');
  // Next start: only the stored hint exists for a user whose token isn't read yet.
  storage.set('vm_admin_hint_next_start', '1');
  const next = { uid: 'next_start', email: 'n@example.com' };
  assert.equal(admin.adminClaimKnown(next), true);
  assert.equal(admin.isSuperAdmin(next), true);
  // Token can't be read and nothing is known: settles as not admin, never waits.
  const offline = { uid: 'offline_user', getIdTokenResult: async () => { throw new Error('auth/network-request-failed'); } };
  assert.equal(await admin.loadAdminClaim(offline), false);
  assert.equal(admin.adminClaimKnown(offline), true);
  const plain = { uid: 'hint_plain', email: 'p@example.com', getIdTokenResult: async () => ({ claims: {} }) };
  await admin.loadAdminClaim(plain);
  assert.equal(storage.get('vm_admin_hint_hint_plain'), '0');
});

test('system announcement publish, get, and clear', async () => {
  await admin.setSystemAnnouncement({ message: 'Scheduled Upgrade', level: 'warning' });
  const ann = admin.getSystemAnnouncement();
  assert.equal(ann.message, 'Scheduled Upgrade');
  assert.equal(ann.level, 'warning');
  assert.equal(ann.active, true);

  await admin.clearSystemAnnouncement();
  assert.equal(admin.getSystemAnnouncement(), null);
});

test('maintenance mode enable, get, and disable', async () => {
  await admin.setMaintenanceMode(true, 'Server maintenance');
  let maint = admin.getMaintenanceMode();
  assert.equal(maint.active, true);
  assert.equal(maint.reason, 'Server maintenance');

  await admin.setMaintenanceMode(false);
  maint = admin.getMaintenanceMode();
  assert.equal(maint.active, false);
});

test('registerUserPresence creates and updates presence in user directory', async () => {
  await admin.registerUserPresence({ uid: 'user_1', email: 'user@example.com', metadata: { creationTime: '2026-10-01' } });
  assert.ok(firestoreDocs.has('user_directory/user_1'));
  assert.equal(firestoreDocs.get('user_directory/user_1').email, 'user@example.com');

  const users = await admin.getRegisteredUsers();
  assert.equal(users.length, 1);
  assert.equal(users[0].role, 'Member');

  await admin.updateRegisteredUser('user_1', { status: 'Suspended', verified_by_admin: true });
  assert.equal(firestoreDocs.get('user_directory/user_1').status, 'Suspended');
  assert.equal(firestoreDocs.get('user_directory/user_1').verified_by_admin, true);

  await admin.deleteRegisteredUser({ uid: 'user_1', email: 'user@example.com' });
  assert.equal(firestoreDocs.has('user_directory/user_1'), false);
});

test('a user directory change and its admin_audit record are written together or not at all', async () => {
  const auditCount = () => [...firestoreDocs.keys()].filter(k => k.startsWith('admin_audit/')).length;
  const auditActions = () => [...firestoreDocs.entries()].filter(([k]) => k.startsWith('admin_audit/')).map(([, v]) => v.action);
  firestoreDocs.set('user_directory/user_2', { uid: 'user_2', email: 'two@example.com' });

  await admin.updateRegisteredUser('user_2', { status: 'Suspended' });
  assert.equal(firestoreDocs.get('user_directory/user_2').status, 'Suspended');
  assert.ok(auditActions().includes('USER_DIRECTORY_UPDATE'));

  // If the write fails, neither the change nor its audit record lands.
  const before = auditCount();
  adminAdapter.failNextCommit = true;
  await assert.rejects(admin.updateRegisteredUser('user_2', { status: 'Active' }));
  assert.equal(firestoreDocs.get('user_directory/user_2').status, 'Suspended');
  assert.equal(auditCount(), before);

  adminAdapter.failNextCommit = true;
  await assert.rejects(admin.deleteRegisteredUser({ uid: 'user_2', email: 'two@example.com' }));
  assert.ok(firestoreDocs.has('user_directory/user_2'));
  assert.equal(auditCount(), before);

  await admin.deleteRegisteredUser({ uid: 'user_2', email: 'two@example.com' });
  assert.equal(firestoreDocs.has('user_directory/user_2'), false);
  assert.ok(auditActions().includes('USER_DIRECTORY_DELETE'));
});

test('flushSystemCache preserves critical offline drafts and security keys', async () => {
  storage.set('vm_payment_draft:user_1:d1', JSON.stringify({ id: 'd1' }));
  storage.set('vm_pin_hash', 'hash123');
  storage.set('vm_theme', 'dark');
  storage.set('random_volatile_cache', 'temp_data');

  await admin.flushSystemCache();

  assert.equal(storage.get('vm_payment_draft:user_1:d1'), JSON.stringify({ id: 'd1' }));
  assert.equal(storage.get('vm_pin_hash'), 'hash123');
  assert.equal(storage.get('vm_theme'), 'dark');
  assert.equal(storage.has('random_volatile_cache'), false);
});

test('admin actions record append-only entries in admin_audit and fetchRemoteAuditLog retrieves them', async () => {
  await admin.setSystemAnnouncement({ message: 'Audit check', level: 'info' });
  await admin.setMaintenanceMode(true, 'Testing audit');

  const entries = await admin.fetchRemoteAuditLog(50);
  assert.ok(entries.length >= 2);
  const actions = entries.map(e => e.action);
  assert.ok(actions.includes('ANNOUNCEMENT_PUBLISH'));
  assert.ok(actions.includes('MAINTENANCE_TOGGLE'));
  assert.equal(entries[0].admin, 'isuru@moneymanager.app');
  assert.equal(entries[0].uid, 'admin_uid');

  // Non-super-admin cannot write remote audit entries
  testAuth.currentUser = { email: 'member@example.com', uid: 'member_1' };
  const ok = await admin.writeRemoteAudit('UNAUTHORIZED_TRY', 'System', 'Should be blocked');
  assert.equal(ok, false);
});
