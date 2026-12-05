const test = require('node:test');
const assert = require('node:assert/strict');
const { handleScanBill, DAILY_LIMIT, GLOBAL_DAILY_LIMIT, pdfPageCount } = require('../scanBill');

// 4 bytes of "image" is enough: the function never decodes the picture itself.
const BASE64 = Buffer.from('FAKE-IMAGE-BYTES-SECRET').toString('base64');
const NOW = () => new Date('2026-12-05T20:00:00Z'); // 2026-12-06 01:30 in Colombo

const f = (value, confidence = 'high') => ({ value, confidence });
function modelJson(over = {}) {
  return {
    merchant: f('Ceylon Electricity Board'),
    total: f('4250.50'),
    subtotal: f('4000'),
    tax: f('250.50'),
    billDate: f('2026-11-28'),
    dueDate: f('2026-12-12'),
    currency: f('LKR'),
    accountNo: f('0123456789'),
    lineItems: [{ description: 'Energy charge', amount: '4000', confidence: 'high' }],
    ...over,
  };
}
const reply = (obj, extra = {}) => ({
  stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }],
  usage: { input_tokens: 1200, output_tokens: 150 },
  ...extra,
});

function fakeAnthropic(response) {
  const calls = [];
  return {
    calls,
    messages: {
      create: async (params) => {
        calls.push(params);
        if (response instanceof Error) throw response;
        return typeof response === 'function' ? response(params) : response;
      },
    },
  };
}

// Just the bits of Firestore the function uses: db.doc(path) and db.runTransaction(tx.get/tx.set).
function fakeDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    doc: (path) => ({ path }),
    runTransaction: async (fn) => {
      const pending = new Map();
      const tx = {
        get: async (ref) => ({ exists: store.has(ref.path), data: () => store.get(ref.path) }),
        set: (ref, data) => { pending.set(ref.path, data); },
      };
      const out = await fn(tx);
      for (const [k, v] of pending) store.set(k, v);
      return out;
    },
  };
}

const request = (over = {}) => ({ auth: { uid: 'user-1' }, data: { mime: 'image/jpeg', base64: BASE64 }, ...over });
const deps = (over = {}) => ({ anthropic: fakeAnthropic(reply(modelJson())), db: fakeDb(), model: 'claude-opus-5-5', now: NOW, ...over });
const code = (c) => (e) => { assert.equal(e.code, c, `expected ${c}, got ${e.code}: ${e.message}`); return true; };

test('no sign-in is refused before anything else happens', async () => {
  const d = deps();
  await assert.rejects(handleScanBill(request({ auth: null }), d), code('unauthenticated'));
  assert.equal(d.anthropic.calls.length, 0);
  assert.equal(d.db.store.size, 0);
});

test('a bad file type is invalid-argument and does not use up a scan', async () => {
  const d = deps();
  await assert.rejects(handleScanBill(request({ data: { mime: 'image/gif', base64: BASE64 } }), d), code('invalid-argument'));
  await assert.rejects(handleScanBill(request({ data: { mime: 'image/jpeg', base64: '' } }), d), code('invalid-argument'));
  await assert.rejects(handleScanBill(request({ data: { mime: 'image/jpeg', base64: 'not base64 !!' } }), d), code('invalid-argument'));
  await assert.rejects(handleScanBill(request({ data: null }), d), code('invalid-argument'));
  assert.equal(d.anthropic.calls.length, 0);
  assert.equal(d.db.store.size, 0);
});

test('size limits: 5 MB for images, 7 MB for PDFs', async () => {
  const big = (mb) => Buffer.alloc(mb * 1024 * 1024 + 3, 1).toString('base64');
  const d = deps();
  await assert.rejects(handleScanBill(request({ data: { mime: 'image/png', base64: big(5) } }), d), code('invalid-argument'));
  await assert.rejects(handleScanBill(request({ data: { mime: 'application/pdf', base64: big(7) } }), d), code('invalid-argument'));
  // A 6 MB PDF is fine (images would not be).
  const ok = await handleScanBill(request({ data: { mime: 'application/pdf', base64: big(6) } }), d);
  assert.equal(ok.merchant, 'Ceylon Electricity Board');
});

test('valid output passes through in the AiResult shape', async () => {
  const d = deps();
  const out = await handleScanBill(request(), d);
  assert.deepEqual(out, {
    merchant: 'Ceylon Electricity Board', total: '4250.50', subtotal: '4000', tax: '250.50',
    billDate: '2026-11-28', dueDate: '2026-12-12', currency: 'LKR', accountNo: '0123456789',
    lineItems: [{ description: 'Energy charge', amount: '4000' }],
  });
});

test('the API call has the documented shape: model, schema, low effort, image block, no banned params', async () => {
  const d = deps();
  await handleScanBill(request(), d);
  const p = d.anthropic.calls[0];
  assert.equal(p.model, 'claude-opus-5-5');
  assert.equal(p.max_tokens, 16000);
  assert.equal(p.output_config.effort, 'low');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.ok(p.output_config.format.schema.properties.total);
  for (const banned of ['temperature', 'top_p', 'top_k', 'thinking']) assert.ok(!(banned in p), banned);
  const [msg] = p.messages;
  assert.equal(msg.role, 'user');
  assert.equal(msg.content[0].type, 'image');
  assert.deepEqual(msg.content[0].source, { type: 'base64', media_type: 'image/jpeg', data: BASE64 });
  assert.equal(msg.content[1].type, 'text');
  assert.match(msg.content[1].text, /never guess/i);
});

test('a PDF is sent as a document block', async () => {
  const d = deps();
  await handleScanBill(request({ data: { mime: 'application/pdf', base64: BASE64 } }), d);
  assert.equal(d.anthropic.calls[0].messages[0].content[0].type, 'document');
  assert.equal(d.anthropic.calls[0].messages[0].content[0].source.media_type, 'application/pdf');
});

test('an amount with a comma is nulled, other fields stay', async () => {
  const d = deps({ anthropic: fakeAnthropic(reply(modelJson({ total: f('4,250'), tax: f('250.123') }))) });
  const out = await handleScanBill(request(), d);
  assert.equal(out.total, null);
  assert.equal(out.tax, null);
  assert.equal(out.subtotal, '4000');
  assert.equal(out.merchant, 'Ceylon Electricity Board');
});

test('low-confidence fields become null', async () => {
  const d = deps({ anthropic: fakeAnthropic(reply(modelJson({ total: f('4250.50', 'low'), dueDate: f('2026-12-12', 'low') }))) });
  const out = await handleScanBill(request(), d);
  assert.equal(out.total, null);
  assert.equal(out.dueDate, null);
  assert.equal(out.billDate, '2026-11-28');
});

test('impossible dates, bad currency and over-long strings are nulled or capped', async () => {
  const j = modelJson({
    billDate: f('2026-02-30'), dueDate: f('12/12/2026'), currency: f('rupees'),
    accountNo: f('9'.repeat(31)), merchant: f('  ' + 'M'.repeat(150) + '  '),
  });
  const out = await handleScanBill(request(), deps({ anthropic: fakeAnthropic(reply(j)) }));
  assert.equal(out.billDate, null);
  assert.equal(out.dueDate, null);
  assert.equal(out.currency, null);
  assert.equal(out.accountNo, null);
  assert.equal(out.merchant, 'M'.repeat(100));
});

test('line items: invalid or low-confidence rows dropped, at most 50 kept', async () => {
  const items = [
    { description: 'Good', amount: '10.00', confidence: 'high' },
    { description: 'Comma', amount: '1,000', confidence: 'high' },
    { description: 'Unsure', amount: '5', confidence: 'low' },
    { description: '', amount: '5', confidence: 'high' },
    ...Array.from({ length: 60 }, (_, i) => ({ description: `Row ${i}`, amount: '1', confidence: 'high' })),
  ];
  const out = await handleScanBill(request(), deps({ anthropic: fakeAnthropic(reply(modelJson({ lineItems: items }))) }));
  assert.equal(out.lineItems.length, 50);
  assert.deepEqual(out.lineItems[0], { description: 'Good', amount: '10.00' });
  assert.ok(!out.lineItems.some((i) => i.description === 'Comma' || i.description === 'Unsure'));
});

test('refusal and max_tokens are unavailable', async () => {
  for (const stop_reason of ['refusal', 'max_tokens']) {
    const d = deps({ anthropic: fakeAnthropic(reply(modelJson(), { stop_reason })) });
    await assert.rejects(handleScanBill(request(), d), code('unavailable'));
  }
});

test('unparseable model output and API errors are unavailable', async () => {
  await assert.rejects(handleScanBill(request(), deps({ anthropic: fakeAnthropic(reply('not json')) })), code('unavailable'));
  await assert.rejects(handleScanBill(request(), deps({ anthropic: fakeAnthropic(reply('[1,2]')) })), code('unavailable'));
  await assert.rejects(handleScanBill(request(), deps({ anthropic: fakeAnthropic(Object.assign(new Error('boom'), { status: 529 })) })), code('unavailable'));
});

test('the 21st scan of the day is resource-exhausted and never reaches the API', async () => {
  const d = deps();
  for (let i = 0; i < DAILY_LIMIT; i++) await handleScanBill(request(), d);
  assert.equal(d.anthropic.calls.length, 20);
  await assert.rejects(handleScanBill(request(), d), (e) => {
    assert.equal(e.code, 'resource-exhausted');
    assert.equal(e.message, 'Daily AI scan limit reached (20)');
    return true;
  });
  assert.equal(d.anthropic.calls.length, 20);
});

test('the counter is per user and per Colombo day', async () => {
  const d = deps();
  await handleScanBill(request(), d);
  // 20:00Z on 5 Dec is already 6 Dec in Colombo.
  assert.deepEqual([...d.db.store.keys()].sort(), ['aiScanTotals/2026-12-06', 'aiScanUsage/user-1_2026-12-06']);
  await handleScanBill(request({ auth: { uid: 'user-2' } }), d);
  assert.ok(d.db.store.has('aiScanUsage/user-2_2026-12-06'));
  const next = { ...d, now: () => new Date('2026-12-06T20:00:00Z') };
  await handleScanBill(request(), next);
  assert.equal(d.db.store.get('aiScanUsage/user-1_2026-12-06').count, 1);
  assert.equal(d.db.store.get('aiScanUsage/user-1_2026-12-07').count, 1);
});

test('the counter expires two days after the scan (for the TTL policy)', async () => {
  const d = deps();
  await handleScanBill(request(), d);
  const doc = d.db.store.get('aiScanUsage/user-1_2026-12-06');
  assert.ok(doc.expireAt instanceof Date);
  assert.equal(doc.expireAt.toISOString(), '2026-12-07T20:00:00.000Z');
  assert.deepEqual(Object.keys(doc).sort(), ['count', 'date', 'expireAt', 'uid']);
});

test('the global daily cap stops all users once reached, without calling the API', async () => {
  const d = deps({ db: fakeDb({ 'aiScanTotals/2026-12-06': { date: '2026-12-06', count: GLOBAL_DAILY_LIMIT } }) });
  await assert.rejects(handleScanBill(request({ auth: { uid: 'fresh-user' } }), d), (e) => {
    assert.equal(e.code, 'resource-exhausted');
    assert.equal(e.message, 'AI reading is busy today. Try again tomorrow.');
    return true;
  });
  assert.equal(d.anthropic.calls.length, 0);
  assert.equal(d.db.store.has('aiScanUsage/fresh-user_2026-12-06'), false);
});

test('the global counter goes up with every user and expires too', async () => {
  const d = deps();
  await handleScanBill(request(), d);
  await handleScanBill(request({ auth: { uid: 'user-2' } }), d);
  const t = d.db.store.get('aiScanTotals/2026-12-06');
  assert.equal(t.count, 2);
  assert.ok(t.expireAt instanceof Date);
});

const pdfOf = (n, { count = true } = {}) => {
  const kids = Array.from({ length: n }, (_, i) => `${i + 3} 0 R`).join(' ');
  let s = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [${kids}]${count ? ` /Count ${n}` : ''} >> endobj\n`;
  for (let i = 0; i < n; i++) s += `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj\n`;
  return Buffer.from(s + '%%EOF', 'latin1').toString('base64');
};

test('pdfPageCount reads page objects and the /Count of the page tree', () => {
  assert.equal(pdfPageCount(pdfOf(1)), 1);
  assert.equal(pdfPageCount(pdfOf(3)), 3);
  assert.equal(pdfPageCount(pdfOf(12)), 12);
  assert.equal(pdfPageCount(pdfOf(5, { count: false })), 5);
  assert.equal(pdfPageCount(Buffer.from('%PDF-1.7 compressed').toString('base64')), 0);
});

test('a PDF over 3 pages is refused before it uses a scan or reaches the API', async () => {
  const d = deps();
  await assert.rejects(handleScanBill(request({ data: { mime: 'application/pdf', base64: pdfOf(4) } }), d), (e) => {
    assert.equal(e.code, 'invalid-argument');
    assert.equal(e.message, 'AI reading takes PDFs of up to 3 pages');
    return true;
  });
  assert.equal(d.anthropic.calls.length, 0);
  assert.equal(d.db.store.size, 0);
  await handleScanBill(request({ data: { mime: 'application/pdf', base64: pdfOf(3) } }), d);
  assert.equal(d.anthropic.calls.length, 1);
});

test('the scan is counted even when the AI call then fails', async () => {
  const d = deps({ anthropic: fakeAnthropic(new Error('down')) });
  await assert.rejects(handleScanBill(request(), d), code('unavailable'));
  assert.equal(d.db.store.get('aiScanUsage/user-1_2026-12-06').count, 1);
});

test('logging never contains the image data or the bill text', async () => {
  const seen = [];
  const methods = ['log', 'info', 'warn', 'error', 'debug'];
  const originals = methods.map((m) => console[m]);
  methods.forEach((m) => { console[m] = (...a) => seen.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); });
  try {
    await handleScanBill(request(), deps());
    await assert.rejects(handleScanBill(request(), deps({ anthropic: fakeAnthropic(reply('Ceylon Electricity Board 0123456789 not json')) })));
    await assert.rejects(handleScanBill(request(), deps({ anthropic: fakeAnthropic(new Error(`failed on ${BASE64}`)) })));
  } finally {
    methods.forEach((m, i) => { console[m] = originals[i]; });
  }
  const all = seen.join('\n');
  assert.ok(all.length > 0, 'expected some safe log lines');
  assert.ok(!all.includes(BASE64));
  assert.ok(!all.includes('Ceylon'));
  assert.ok(!all.includes('0123456789'));
  assert.ok(!all.includes('user-1'), 'raw uid should not be logged');
});
