import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** Monthly exclusion checks: who is left, and recording a list. */

const x = loadTs('lib/crm/exclusions.ts');
const { officeDay } = loadTs('lib/crm/cds.ts');
const person = (id, over = {}) => ({ id, full_name: id, job_title: 'DSP', employment: 'active', start_date: '2026-01-05', ended_on: null, ...over });
const full = (id, month, n = 5) => x.SOURCES.slice(0, n).map((s) => ({ month, source: s.key, employee_id: id, other_id: null, result: 'clear', checked_on: month, checked_by: null }));

test('months go back over the new year', () => {
  assert.deepEqual(x.lastMonths('2027-02-03', 4), ['2027-02-01', '2027-01-01', '2026-12-01', '2026-11-01']);
  assert.equal(x.monthLabel('2027-01-01'), 'January 2027');
});

test('who the bell counts', () => {
  const people = x.toCheck([person('old'), person('new', { employment: 'onboarding', start_date: '2027-01-12' }), person('later', { employment: 'onboarding', start_date: '2027-02-20' }), person('gone', { ended_on: '2027-01-02' }), person('inactive', { employment: 'inactive' })],
    [{ id: 'board', full_name: 'B', kind: 'board', active: true }, { id: 'past', full_name: 'P', kind: 'vendor', active: false }], '2027-01-08');
  assert.deepEqual(people.map((p) => p.id), ['old', 'new', 'later', 'board']);
  const left = (checks, today) => x.exclusionLeft(people, checks, today).map((p) => p.id);
  assert.deepEqual(left(full('old', '2026-12-01'), '2027-01-08'), ['new'], 'before the 20th only a new hire near their start');
  assert.deepEqual(left([], '2027-01-20'), ['old', 'new', 'later', 'board']);
  assert.deepEqual(left([...full('old', '2027-01-01'), ...full('new', '2027-01-01', 4)], '2027-01-31'), ['new', 'later', 'board'], 'all five lists or it is not done');
});

const E = (n) => `a5000000-0000-4000-8000-0000000000${n}`;
function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (n) => (n === 'mmd_role' ? { data: role, error: null } : c.rpc(n)) }; };
  const actions = loadTs('app/(dashboard)/dashboard/exclusions/actions.ts', { 'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() } });
  return { ...actions, db, checks: async (id) => (await db().from('exclusion_checks').select('*').eq('employee_id', id)).data };
}

test('a possible match is not wiped when the rest are recorded as clear', async () => {
  const s = setup();
  for (const n of ['b1', 'b2']) await s.db().from('employees').insert({ id: E(n), full_name: n, job_title: 'DSP', employment: 'active' });
  assert.equal((await s.recordCheck(E('b1'), false, 'oig', 'match')).ok, true);
  assert.match((await s.recordRest('oig')).note, /recorded as clear/);
  assert.deepEqual((await s.checks(E('b1'))).map((c) => [c.source, c.result, c.month]), [['oig', 'match', x.monthOf(officeDay())]]);
  assert.equal((await s.checks(E('b2')))[0].result, 'clear');
  await s.recordCheck(E('b1'), false, 'oig', 'clear');
  assert.deepEqual((await s.checks(E('b1'))).map((c) => c.result), ['clear'], 'corrected, not added twice');
  assert.match((await s.recordRest('oig')).note, /already recorded/);
});

test('refuses what it should', async () => {
  const s = setup();
  for (const [i, r] of (await Promise.all([s.recordCheck('no', false, 'oig', 'clear'), s.recordCheck(E('b1'), false, 'google', 'clear'), s.recordCheck(E('b1'), false, 'oig', 'fine'), s.recordRest('google'), s.retireOther('no')])).entries()) assert.equal(r.ok, false, String(i));
  assert.equal((await setup('leadership').recordRest('oig')).ok, false);
});
