import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** The document library and daily reports. */

const d = loadTs('lib/crm/documents.ts');
const { addDays, officeDay } = loadTs('lib/crm/cds.ts');

test('only a full https address is a link', () => {
  assert.equal(d.cleanLink(' https://www.nj.gov/a?b=1 '), 'https://www.nj.gov/a?b=1');
  for (const v of ['http://nj.gov', 'javascript:alert(1)', 'nj.gov', 'https://me:pass@nj.gov', 'https://localhost', 'data:text/html,x']) assert.equal(d.cleanLink(v), null, v);
});

test('review dates', () => {
  const s = (review_on) => d.reviewState({ review_on }, '2027-01-10');
  assert.deepEqual([null, '2027-01-09', '2027-01-10', '2027-02-09', '2027-02-10'].map(s), ['none', 'late', 'soon', 'soon', 'good']);
});

test('the day in a line counts people once', () => {
  const log = [['application', 'a'], ['application', 'a'], ['application', 'b'], ['employee', 'c'], ['team_role', 'x']].map(([entity_type, entity_id]) => ({ entity_type, entity_id }));
  assert.equal(d.daySummary(log, 1), '1 call or message, 2 applicants, 1 staff record');
  assert.equal(d.daySummary([], 0), '');
});

function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (n) => (n === 'mmd_role' ? { data: role, error: null } : c.rpc(n)) }; };
  const mocks = { 'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() } };
  return { db, ...loadTs('app/(dashboard)/dashboard/documents/actions.ts', mocks), ...loadTs('app/(dashboard)/dashboard/reports/actions.ts', mocks) };
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

test('saving keeps the version before', async () => {
  const s = setup();
  const made = await s.saveDocument(null, form({ title: 'Answering the phone', kind: 'procedure', body: 'One' }));
  assert.equal(made.ok, true, made.error);
  await s.saveDocument(made.id, form({ title: 'Answering the phone', kind: 'procedure', body: 'Two' }));
  await s.saveDocument(made.id, form({ title: 'Phones', kind: 'procedure', body: 'Two' }));
  const { data } = await s.db().from('document_versions').select('*').eq('document_id', made.id);
  assert.deepEqual(data.map((v) => v.body), ['One'], 'a new title is not a new version');
});

test('refuses what does not belong', async () => {
  const s = setup();
  const ok = { title: 'T', kind: 'policy', body: 'B' };
  for (const [i, f] of [{ ...ok, title: '' }, { ...ok, kind: 'secret' }, { ...ok, body: '' }, { ...ok, body: 'SSN 123-45-6789' }, { ...ok, link: 'http://x.com' }, { ...ok, review_on: '2027-02-30' }, { ...ok, file_path: '../../etc/passwd' }, { ...ok, file_path: 'library/../secrets.pdf' }].entries()) {
    assert.equal((await s.saveDocument(null, form(f))).ok, false, String(i));
  }
  assert.equal((await setup('viewer').saveDocument(null, form(ok))).ok, false);
});

test('one report a day, for today or yesterday', async () => {
  const s = setup(); const today = officeDay();
  assert.equal((await s.saveReport(form({ day: today, done: 'First' }))).ok, true);
  assert.equal((await s.saveReport(form({ day: today, done: 'Second' }))).ok, true);
  assert.deepEqual((await s.db().from('daily_reports').select('*').eq('day', today)).data.map((r) => r.done), ['Second']);
  for (const f of [{ day: addDays(today, -2), done: 'x' }, { day: addDays(today, 1), done: 'x' }, { day: today, done: ' ' }, { day: today, done: 'SSN 123-45-6789' }]) assert.equal((await s.saveReport(form(f))).ok, false);
  assert.equal((await setup('leadership').saveReport(form({ day: today, done: 'x' }))).ok, false);
});
