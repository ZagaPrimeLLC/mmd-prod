import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** Which licenses need attention, and saving them against a pretend database. */

const { addDays, officeDay } = loadTs('lib/crm/cds.ts');
const { licenseDue, licenseState } = loadTs('lib/crm/licenses.ts');
const today = '2026-12-29';
const person = (over = {}) => ({ id: 'p', employment: 'active', start_date: '2026-01-01', ended_on: null, drives: false, ...over });
const row = (kind, days) => ({ employee_id: 'p', kind, expires_on: addDays(today, days), checked_on: null });

test('each date falls in the right group', () => {
  const want = [[-1, 'expired'], [0, 'week'], [7, 'week'], [8, 'month'], [30, 'month'], [31, 'soon'], [60, 'soon'], [61, 'good']];
  for (const [days, state] of want) assert.equal(licenseState(person(), 'cpr', row('cpr', days), today), state, String(days));
});

test('what is needed depends on the job', () => {
  const kinds = (p, rows = []) => licenseDue(p, rows, today).map((d) => `${d.kind}:${d.state}`);
  assert.deepEqual(kinds(person()), ['cpr:missing']);
  assert.deepEqual(kinds(person({ drives: true }), [row('cpr', 90)]), ['drivers_license:missing', 'auto_insurance:missing', 'registration:missing']);
  assert.deepEqual(kinds(person({ drives: null }), [row('cpr', 90), row('auto_insurance', -5)]), [], 'driving papers only count for people who drive');
  assert.deepEqual(kinds(person({ employment: 'onboarding', start_date: addDays(today, 5) })), [], 'not started yet');
  assert.deepEqual(kinds(person({ employment: 'onboarding', start_date: today })), ['cpr:missing']);
  assert.deepEqual(kinds(person({ ended_on: today })), [], 'has left');
  assert.deepEqual(kinds(person(), [row('cpr', 20), row('professional', -2)]), ['professional:expired', 'cpr:month'], 'most urgent first');
});

function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)) }; };
  const { saveLicenses } = loadTs('app/(dashboard)/dashboard/people/actions.ts', {
    'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() },
  });
  const read = async () => (await db().from('employees').select('*, staff_licenses(*)').eq('id', id).maybeSingle()).data;
  return { saveLicenses, read };
}
const id = 'e0000000-0000-4000-8000-000000000006';
const form = (f) => { const d = new FormData(); for (const [k, v] of Object.entries(f)) d.set(k, v); return d; };

test('saving, clearing and refusing dates', async () => {
  const { saveLicenses, read } = setup();
  const now = officeDay();
  assert.equal((await saveLicenses(id, form({ drives: 'yes', cpr_expires: addDays(now, 200), cpr_checked: now, auto_insurance_expires: addDays(now, 20) }))).ok, true);
  let p = await read();
  assert.equal(p.drives, true);
  assert.deepEqual(p.staff_licenses.map((l) => l.kind).sort(), ['auto_insurance', 'cpr']);

  // Turning driving off hides those fields, and what was recorded stays.
  assert.equal((await saveLicenses(id, form({ drives: 'no', cpr_expires: '', cpr_checked: '' }))).ok, true);
  p = await read();
  assert.equal(p.drives, false);
  assert.deepEqual(p.staff_licenses.map((l) => l.kind), ['auto_insurance']);

  for (const bad of [{ cpr_expires: '2026-02-31' }, { cpr_expires: '0026-01-01' }, { cpr_expires: '', cpr_checked: now }, { cpr_expires: addDays(now, 9), cpr_checked: addDays(now, 1) }, { drives: 'maybe' }]) {
    assert.equal((await saveLicenses(id, form(bad))).ok, false, JSON.stringify(bad));
  }
  assert.equal((await saveLicenses('nope', form({}))).ok, false);
  assert.equal((await setup('leadership').saveLicenses(id, form({ cpr_expires: addDays(now, 9) }))).ok, false);
});
