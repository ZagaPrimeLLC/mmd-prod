import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** Hiring steps that move on their own, and the audit pack. */

const { stepNow, waitingOn } = loadTs('lib/crm/steps.ts');
const { auditLines, auditMonths, csvCell } = loadTs('lib/crm/audit.ts');
const { SOURCES } = loadTs('lib/crm/exclusions.ts');
const T = '2027-01-15';
const hire = (over = {}) => ({ id: 'p', full_name: 'Pat', job_title: 'Direct Support Professional', employment: 'onboarding', step: 'cds', approved_on: '2027-01-02', start_date: '2027-01-20', ended_on: null, drives: false, state_courses: null, ...over });
const cds = { employee_id: 'p', prior_login: 'no', other_agency: null, requested_on: null, granted_on: null, removal_requested_on: null };
const FIRST = ['danielles_law', 'komninos', 'incident_reporting'].map((course) => ({ course, completed_on: '2027-01-10' }));
const cpr = { employee_id: 'p', kind: 'cpr', expires_on: '2028-01-01', checked_on: null };
const all = (result = 'clear') => SOURCES.map((s) => ({ month: '2027-01-01', source: s.key, employee_id: 'p', other_id: null, result, checked_on: T, checked_by: null }));
const none = { cds: null, courses: [], licenses: [], checks: [] };
const full = { cds, courses: [...FIRST, { course: 'orientation', completed_on: '2027-01-12' }], licenses: [cpr], checks: all() };

test('a hire moves as far as the record goes, and no further', () => {
  assert.equal(stepNow(hire(), none, T), 'cds');
  assert.equal(stepNow(hire(), { ...none, cds }, T), 'courses');
  assert.equal(stepNow(hire(), { ...none, cds, courses: FIRST.slice(1) }, T), 'courses');
  assert.equal(stepNow(hire(), { ...none, cds, courses: FIRST }, T), 'cpr');
  assert.equal(stepNow(hire(), { ...full, licenses: [{ ...cpr, expires_on: '2027-01-14' }] }, T), 'cpr', 'an expired CPR card does not count');
  assert.equal(stepNow(hire(), { ...full, checks: all().slice(1) }, T), 'orientation');
  assert.equal(stepNow(hire(), { ...full, checks: all('match') }, T), 'orientation', 'a possible match holds them');
  assert.equal(stepNow(hire({ drives: true }), full, T), 'orientation', 'a driver needs the driving papers');
  assert.equal(stepNow(hire(), full, T), 'ready');
});

test('a person always moves approval and background checks', () => {
  for (const step of ['approved', 'checks']) assert.equal(stepNow(hire({ step }), full, T), step);
  assert.equal(stepNow(hire({ step: null }), full, T), null);
  assert.equal(stepNow(hire({ step: 'cpr' }), none, T), 'cpr', 'never backwards');
  assert.equal(stepNow(hire({ employment: 'active' }), full, T), 'cds', 'only while onboarding');
  assert.equal(stepNow(hire({ job_title: 'Office Manager' }), { ...none, cds }, T), 'cpr', 'office staff skip the state courses');
  assert.match(waitingOn(hire(), 'courses', none, T), /Danielle/);
});

const audit = (over = {}) => ({ ...hire({ employment: 'active', start_date: '2026-11-10', approved_on: '2026-11-01' }), trainings: FIRST.map((t) => ({ ...t, name: t.course, expires_on: null, status: 'complete' })), cds_access: cds, staff_licenses: [cpr], assignments: [], ...over });
test('the audit pack marks what is missing', () => {
  const gaps = (p, checks) => auditLines(p, checks, T).filter((l) => l.gap).map((l) => `${l.part}: ${l.item}`);
  const g = gaps(audit(), all());
  assert.ok(g.includes('State courses: Failure to Report'));
  assert.ok(!g.some((x) => /Danielle|CPR|Exclusion|Employment/.test(x)), g.join('\n'));
  assert.ok(gaps(audit({ staff_licenses: [] }), all()).includes('Licenses and certificates: CPR and First Aid'));
  assert.ok(gaps(audit(), all().slice(1)).includes('Exclusion checks: January 2027'));
  assert.deepEqual(gaps(audit({ employment: 'inactive', ended_on: '2027-01-05', staff_licenses: [], approved_on: null }), []), [], 'someone who left is not chased');
  const seen = auditLines(audit(), all('match'), T).find((l) => l.part === 'Exclusion checks');
  assert.deepEqual([seen.says, seen.gap], ['Possible match on record', true]);
});

test('a month nobody was checked is not called missing before the records began', () => {
  const at = (month) => ({ ...all()[0], month });
  assert.deepEqual(auditMonths([at('2027-01-01'), at('2026-12-01'), at('2026-10-01')], '2026-11-10', null), ['2026-12-01', '2027-01-01']);
  assert.deepEqual(auditMonths([at('2027-01-01'), at('2026-12-01')], null, '2026-12-20'), ['2026-12-01']);
});

test('a name cannot run as a formula in the spreadsheet', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('Pat, Jr'), '"Pat, Jr"');
});

test('saving the record moves them on, and a hire gets a pack that is not sent', async () => {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => pretendClient(cookies);
  const a = loadTs('app/(dashboard)/dashboard/people/actions.ts', { 'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() } });
  const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  const made = await a.saveEmployee(null, form({ full_name: 'Pat', job_title: 'Direct Support Professional', employment: 'onboarding', step: 'cds', workflow_id: 'd0000000-0000-4000-8000-000000000001' }));
  assert.equal(made.ok, true, made.error);
  const { data: pack } = await db().from('assignments').select('*').eq('id', made.pack).maybeSingle();
  assert.deepEqual([pack.status, pack.sent_at, pack.employee_id], ['draft', null, made.id]);
  const step = async () => (await db().from('employees').select('*').eq('id', made.id).maybeSingle()).data.step;
  const saved = await a.saveCds(made.id, form({ prior_login: 'no' }));
  assert.equal(saved.message, 'Moved on to CDS courses.');
  assert.equal(await step(), 'courses');
  await a.saveCourses(made.id, form({ state_courses: '', c_danielles_law: '2026-12-01', c_komninos: '2026-12-01', c_incident_reporting: '2026-12-01' }));
  assert.equal(await step(), 'cpr');
});
