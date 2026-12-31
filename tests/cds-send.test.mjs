import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

const mail = loadTs('lib/crm/cds-mail.ts');
const id = (n) => `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const { officeDay } = loadTs('lib/crm/cds.ts');
const today = officeDay();
// Made up numbers for made up people.
const CODES = ['0000', '0001'];

function setup({ role = 'admin', result = { status: 'sent' }, ready = true, breakRecord = false } = {}) {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => {
    const c = pretendClient(cookies);
    return {
      ...c,
      from: (t) => { if (breakRecord && t === 'cds_emails') return { insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'no', code: '42501' } }) }) }) }; return c.from(t); },
      rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)),
    };
  };
  const sent = [];
  const api = loadTs('app/(dashboard)/dashboard/cds/actions.ts', {
    'next/cache': { revalidatePath: () => {} },
    '@/lib/supabase/server': { createClient: async () => db() },
    '@/lib/crm/cds-deliver': {
      sender: () => (ready ? { ready: true, from: 'office@example.com' } : { ready: false, why: 'Not connected.' }),
      deliver: async (m) => { sent.push(m); return result; },
    },
  });
  const all = async (t) => (await db().from(t).select('*')).data;
  return { ...api, all, sent, jar };
}
const input = (over = {}) => ({
  id: 'c0000000-0000-4000-8000-000000000001', kind: 'request', to: 'cds@example.edu', signedBy: 'Kelvin Example',
  people: [{ id: id(1), userId: 'AExample0000', code: CODES[0] }, { id: id(2), userId: 'BExample0001', code: CODES[1] }], ...over,
});
/** Everything the pretend database holds, unpacked from its cookies. */
const stored = async (api) => JSON.stringify(await Promise.all(['cds_emails', 'cds_access', 'employees', 'activity_log', 'tasks'].map(api.all)));

test('the request is in the format CDS asks for, and the removal keeps its own', () => {
  const r = mail.cdsMail('request', [{ name: 'Avery Example', userId: 'AExample0000', code: '0000' }, { name: 'Blake Example', userId: 'BExample0001', code: '0001' }], 'Kelvin Example');
  assert.equal(r.subject, 'Request for Secondary Access');
  assert.match(r.text, /\n\nFull name: Avery Example\nUserID: AExample0000\nVerification Code: 0000\n\nFull name: Blake Example\nUserID: BExample0001\nVerification Code: 0001\n\nThank you,\n\nKelvin Example\nCDS Administrator\nMMD Community Care$/);
  const gone = mail.cdsMail('removal', [{ name: 'Avery Example', userId: 'AExample0000', code: '0000' }], 'Kelvin Example');
  assert.equal(gone.subject, 'Request for Secondary Access Removal');
  assert.match(gone.text, /1\. Avery Example, last four of SSN 0000, CDS Learner ID AExample0000/);
  assert.doesNotMatch(r.text + gone.text, /[\u2013\u2014]/);
});

test('a missing first initial and a code that does not match are pointed out', () => {
  assert.equal(mail.lookAgain('Avery Example', 'AExample0000', '0000'), null);
  assert.match(mail.lookAgain('Avery Example', 'Example0000', '0000'), /start with AExample/);
  assert.match(mail.lookAgain('Avery Example', 'AExample0000', '0001'), /do not match/);
  assert.equal(mail.lookAgain('Avery Example', '', ''), null);
});

test('addresses: only one plain address, and anything outside Rutgers is flagged', () => {
  for (const ok of ['cdsta@rwjms.rutgers.edu', 'CDSTA@rutgers.edu']) { assert.ok(mail.isEmail(ok)); assert.ok(!mail.outsideCds(ok)); }
  for (const bad of ['', 'x', 'a@b', 'a@b.co,c@d.co', 'a@b.co\nBcc: c@d.co', 'A <a@b.co>']) assert.ok(!mail.isEmail(bad), bad);
  for (const out of ['a@example.com', 'a@notrutgers.edu', 'a@rutgers.edu.example.com']) assert.ok(mail.outsideCds(out), out);
});

test('sending: the email holds the numbers, and nothing that is kept does', async () => {
  const api = setup();
  const logs = [];
  const real = [console.log, console.error];
  console.log = console.error = (...a) => logs.push(a.join(' '));
  const r = await api.sendCds(input());
  [console.log, console.error] = real;
  assert.equal(r.ok, true);
  assert.match(r.message, /Sent to cds@example\.edu for 2 people/);
  assert.equal(api.sent.length, 1);
  assert.equal(api.sent[0].to, 'cds@example.edu');
  assert.match(api.sent[0].text, /UserID: BExample0001\nVerification Code: 0001/);
  const [record] = await api.all('cds_emails');
  assert.deepEqual([record.status, record.sent_to, record.sent_from, record.signed_by, record.names], ['sent', 'cds@example.edu', 'office@example.com', 'Kelvin Example', ['Avery Example', 'Blake Example']]);
  for (const kept of [await stored(api), JSON.stringify(r), logs.join()]) assert.doesNotMatch(kept, /Example000|Verification/);
  for (const n of [1, 2]) {
    const a = (await api.all('cds_access')).find((x) => x.employee_id === id(n));
    assert.deepEqual([a.prior_login, a.requested_on], ['yes', today]);
  }
});

test('the same email cannot go twice', async () => {
  const api = setup();
  assert.equal((await api.sendCds(input())).ok, true);
  const again = await api.sendCds(input());
  assert.equal(again.ok, false);
  assert.equal(again.over, true);
  assert.equal(api.sent.length, 1);
});

test('a failed send says so, and nobody is marked as requested', async () => {
  const api = setup({ result: { status: 'failed', error: 'Microsoft did not send the email (403 ErrorAccessDenied)' } });
  const before = JSON.stringify(await api.all('cds_access'));
  const r = await api.sendCds(input());
  assert.match(r.error, /^Nothing was sent\. Microsoft did not send/);
  assert.equal(r.over, undefined);
  assert.equal(JSON.stringify(await api.all('cds_access')), before);
  assert.deepEqual((await api.all('cds_emails')).map((e) => e.status), ['failed']);
  assert.doesNotMatch(await stored(api), /Example000/);
});

test('a dropped connection is not called a failure, and is not offered again', async () => {
  const api = setup({ result: { status: 'unsure', error: 'Microsoft mail could not be reached' } });
  const before = JSON.stringify(await api.all('cds_access'));
  const r = await api.sendCds(input());
  assert.match(r.error, /may or may not have gone.*Sent folder of office@example\.com/);
  assert.equal(r.over, true);
  assert.equal(JSON.stringify(await api.all('cds_access')), before);
});

test('nothing leaves without a record of it, a sender, or permission', async () => {
  const none = setup({ breakRecord: true });
  assert.match((await none.sendCds(input())).error, /Nothing was sent/);
  const off = setup({ ready: false });
  assert.match((await off.sendCds(input())).error, /Nothing was sent\. Not connected/);
  assert.equal((await off.all('cds_emails')).length, 0);
  for (const role of ['leadership', 'viewer', null]) assert.equal((await setup({ role }).sendCds(input())).ok, false);
  for (const api of [none, off]) assert.equal(api.sent.length, 0);
});

test('what the page sends is checked again', async () => {
  const api = setup();
  const p = input().people;
  for (const bad of [
    { to: 'a@b.co, c@d.co' }, { to: '' }, { signedBy: '' }, { signedBy: 'jexample0000' }, { kind: 'other' }, { id: 'x' }, { people: [] }, { people: null },
    { people: [p[0], p[0]] }, { people: [{ ...p[0], code: '12' }] }, { people: [{ ...p[0], userId: 'A Example\nBcc: x' }] },
    { people: Array.from({ length: 26 }, (_, i) => ({ ...p[0], id: id(i + 1) })) },
  ]) assert.equal((await api.sendCds(input(bad))).ok, false, JSON.stringify(bad));
  assert.equal((await api.sendCds(undefined)).ok, false);
  assert.equal(api.sent.length, 0);
  assert.equal((await api.all('cds_emails')).length, 0);
});

test('the usual address can be changed, by people who can write', async () => {
  const api = setup();
  assert.equal((await api.saveCdsAddress('CDSTA@rutgers.edu')).ok, true);
  assert.equal((await api.all('cds_setup'))[0].send_to, 'CDSTA@rutgers.edu');
  assert.equal((await api.saveCdsAddress('nope')).ok, false);
  assert.equal((await setup({ role: 'leadership' }).saveCdsAddress('a@rutgers.edu')).ok, false);
});

test('only the live site can send, from the CDS mailbox when there is one', async () => {
  const calls = [];
  const load = (env, token = 'signed') => {
    for (const k of ['VERCEL_ENV', 'MMD_MAIL_TENANT_ID', 'MMD_MAIL_CLIENT_ID', 'MMD_MAIL_FROM', 'MMD_CDS_FROM']) delete process.env[k];
    Object.assign(process.env, env);
    return loadTs('lib/crm/cds-deliver.ts', { 'next/headers': { headers: async () => new Headers(token ? { 'x-vercel-oidc-token': token } : {}) } });
  };
  const live = { VERCEL_ENV: 'production', MMD_MAIL_TENANT_ID: 't', MMD_MAIL_CLIENT_ID: 'c', MMD_MAIL_FROM: 'alerts@example.com' };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push([url, init.body]); return String(url).includes('login.') ? Response.json({ access_token: 'x' }) : new Response(null, { status: 202 }); };
  const m = { to: 'cds@example.edu', subject: 'S', text: 'T' };
  try {
    assert.equal(load({ ...live, VERCEL_ENV: 'preview' }).sender().ready, false);
    assert.equal((await load({ ...live, VERCEL_ENV: 'preview' }).deliver(m)).status, 'failed');
    assert.equal(load({ VERCEL_ENV: 'production' }).sender().ready, false);
    assert.equal((await load(live, null).deliver(m)).status, 'failed');
    assert.equal(calls.length, 0);
    assert.equal(load(live).sender().from, 'alerts@example.com');
    assert.equal((await load({ ...live, MMD_CDS_FROM: 'admin@example.com' }).deliver(m)).status, 'sent');
    assert.match(calls[1][0], /users\/admin%40example\.com\/sendMail/);
    globalThis.fetch = async (url) => { if (String(url).includes('login.')) return Response.json({ access_token: 'x' }); throw new Error('dropped'); };
    assert.equal((await load(live).deliver(m)).status, 'unsure');
    globalThis.fetch = async (url) => (String(url).includes('login.') ? Response.json({ access_token: 'x' }) : Response.json({ error: { code: 'ErrorAccessDenied' } }, { status: 403 }));
    assert.deepEqual(await load(live).deliver(m), { status: 'failed', error: 'Microsoft did not send the email (403 ErrorAccessDenied)' });
  } finally { globalThis.fetch = real; load({}); }
});

test('a send that never reported back stops saying Sending', () => {
  const at = (ms) => new Date(Date.now() - ms).toISOString();
  assert.equal(mail.outcome({ status: 'sending', created_at: at(5000) }).label, 'Sending');
  assert.equal(mail.outcome({ status: 'sending', created_at: at(600000) }).label, 'Not confirmed');
  assert.equal(mail.outcome({ status: 'failed', created_at: at(0) }).label, 'Not sent');
});
