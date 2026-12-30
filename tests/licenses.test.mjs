import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** Which licenses need attention, and saving them against a pretend database. */

const { addDays, officeDay } = loadTs('lib/crm/cds.ts');
const { licenseDue, licenseKey, licenseKinds, licenseRow, licenseState } = loadTs('lib/crm/licenses.ts');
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

test('anything else that runs out is kept under its own name', () => {
  assert.equal(licenseKey(' cpr '), 'cpr');
  assert.equal(licenseKey("driver's license"), 'drivers_license');
  assert.equal(licenseKey('chha  Certificate', ['CHHA certificate']), 'CHHA certificate');
  assert.equal(licenseKey('  Boat   license '), 'Boat license');
  assert.deepEqual(licenseKinds([row('Zed', 1), row('cpr', 1), row('CHHA certificate', 1)]).slice(5), ['CHHA certificate', 'Zed']);
  assert.deepEqual(licenseDue(person(), [row('cpr', 90), row('CHHA certificate', 5)], today).map((d) => `${d.kind}:${d.state}`), ['CHHA certificate:week']);
  assert.match(licenseRow({ ...person(), full_name: 'x' }, row('auto_insurance', -5), today).note, /not marked as driving/);
});

function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)) }; };
  const { saveLicenses } = loadTs('app/(dashboard)/dashboard/people/actions.ts', {
    'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() },
  });
  const { saveLicense, removeLicense } = loadTs('app/(dashboard)/dashboard/licenses/actions.ts', {
    'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() },
  });
  const all = async () => (await db().from('staff_licenses').select('*')).data.map((l) => `${l.employee_id.slice(-1)} ${l.kind} ${l.expires_on}`).sort();
  const read = async () => (await db().from('employees').select('*, staff_licenses(*)').eq('id', id).maybeSingle()).data;
  return { saveLicenses, saveLicense, removeLicense, read, all };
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

test('adding, renewing, moving and removing one license', async () => {
  const { saveLicense, removeLicense, read, all } = setup();
  const now = officeDay();
  const other = id.replace(/6$/, '7');
  const at = (n) => addDays(now, n);
  assert.equal((await saveLicense(null, form({ person: id, kind: 'other', name: 'CHHA certificate', expires_on: at(90), checked_on: now }))).ok, true);
  assert.match((await saveLicense(null, form({ person: id, kind: 'other', name: 'chha certificate', expires_on: at(400) }))).message, /replaced the one that expires/);
  assert.deepEqual(await all(), [`6 CHHA certificate ${at(400)}`]);

  // A driving paper means they drive.
  assert.match((await saveLicense(null, form({ person: id, kind: 'drivers_license', expires_on: at(50) }))).message, /driving for work/);
  assert.equal((await read()).drives, true);

  // Put on the wrong person, then moved.
  const was = { employee_id: id, kind: 'CHHA certificate' };
  assert.equal((await saveLicense(was, form({ person: other, kind: 'CHHA certificate', expires_on: at(300) }))).ok, true);
  assert.deepEqual(await all(), [`6 drivers_license ${at(50)}`, `7 CHHA certificate ${at(300)}`]);
  assert.equal((await saveLicense(was, form({ person: id, kind: 'CHHA certificate', expires_on: at(300) }))).ok, false, 'already moved');
  await saveLicense(null, form({ person: id, kind: 'CHHA certificate', expires_on: at(10) }));
  assert.match((await saveLicense({ employee_id: other, kind: 'CHHA certificate' }, form({ person: id, kind: 'CHHA certificate', expires_on: at(300) }))).error, /already has/);

  assert.equal((await removeLicense({ employee_id: other, kind: 'CHHA certificate' })).ok, true);
  assert.equal((await removeLicense({ employee_id: other, kind: 'CHHA certificate' })).ok, false);
  assert.deepEqual(await all(), [`6 CHHA certificate ${at(10)}`, `6 drivers_license ${at(50)}`]);

  for (const bad of [{ kind: 'cpr' }, { kind: 'other', expires_on: at(1) }, { kind: 'other', name: 'License 4471820', expires_on: at(1) }, { kind: 'cpr', expires_on: at(1), checked_on: at(1) }, { kind: 'cpr', expires_on: '2026-02-31' }]) {
    assert.equal((await saveLicense(null, form({ person: id, ...bad }))).ok, false, JSON.stringify(bad));
  }
  assert.equal((await saveLicense(null, form({ kind: 'cpr', expires_on: at(1) }))).ok, false, 'nobody chosen');
  const looker = setup('leadership');
  assert.equal((await looker.saveLicense(null, form({ person: id, kind: 'cpr', expires_on: at(1) }))).ok, false);
  assert.equal((await looker.removeLicense(was)).ok, false);
});
