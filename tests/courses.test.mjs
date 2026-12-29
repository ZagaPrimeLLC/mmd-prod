import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** When each state course is due, and saving them against a pretend database. */

const { addDays, officeDay } = loadTs('lib/crm/cds.ts');
const { COURSES, COURSE_GROUPS, courseDue, courseFromName, courseProgress, courseSays, courseView, nextYear, takesCourses } = loadTs('lib/crm/courses.ts');
const today = '2027-03-01';
const person = (over = {}) => ({ id: 'p', employment: 'onboarding', job_title: 'Direct Support Professional', start_date: '2027-03-10', ended_on: null, state_courses: null, ...over });
const done = (course, completed_on) => ({ course, completed_on });

test('every course is in one group, and keys are not repeated', () => {
  assert.equal(new Set(COURSES.map((c) => c.key)).size, COURSES.length);
  for (const c of COURSES) assert.equal(COURSE_GROUPS.filter((g) => g.days === c.days).length, 1, c.key);
});

test('deadlines count from the start date', () => {
  const due = (key, p = person()) => courseView(p, key, [], today).due_on;
  assert.equal(due('danielles_law'), '2027-03-09', 'the day before they start');
  assert.equal(due('pane'), '2027-05-09');
  assert.equal(due('hipaa'), '2027-06-08');
  assert.equal(due('trauma'), '2027-09-06');
  assert.equal(due('failure_to_report'), '2027-05-09');
  assert.equal(due('failure_to_report', person({ start_date: '2026-12-31' })), '2026-12-31', 'hired before 2027');
  assert.equal(due('failure_to_report', person({ start_date: null, employment: 'active' })), '2026-12-31');
  assert.equal(due('medication'), null);
});

test('late, due soon, later and finished', () => {
  const state = (start) => courseView(person({ start_date: start }), 'komninos', [], today).state;
  assert.deepEqual(['2027-03-01', '2027-03-02', '2027-03-16', '2027-03-17'].map(state), ['late', 'soon', 'soon', 'later']);
  assert.equal(courseView(person(), 'komninos', [done('komninos', '2027-02-20')], today).state, 'done');
  assert.equal(courseSays(courseView(person(), 'komninos', [], today)), 'Due Mar 9, 2027');
});

test('yearly courses come round again, and the latest one counts', () => {
  const v = (rows) => courseView(person({ start_date: '2026-08-01' }), 'fire', rows, today);
  assert.equal(v([done('fire', '2026-03-10')]).due_on, '2027-03-10');
  assert.equal(v([done('fire', '2026-03-10')]).state, 'soon');
  assert.equal(v([done('fire', '2026-03-10'), done('fire', '2027-02-25')]).state, 'done');
  assert.equal(v([done('fire', '2026-02-10')]).state, 'late');
  assert.equal(nextYear('2028-02-29'), '2029-02-28');
});

test('who is chased', () => {
  const keys = (p, rows = []) => courseDue(p, rows, today).map((d) => d.key);
  assert.deepEqual(keys(person()), ['danielles_law', 'komninos', 'incident_reporting', 'orientation']);
  assert.deepEqual(keys(person({ job_title: 'Office Manager' })), []);
  assert.equal(keys(person({ job_title: 'Office Manager', state_courses: true })).length, 4);
  assert.deepEqual(keys(person({ state_courses: false })), []);
  assert.deepEqual(keys(person({ employment: 'applicant' })), []);
  assert.deepEqual(keys(person({ start_date: null })), [], 'no start date yet');
  // People here before tracking began are not called late for what was never typed in.
  const old = person({ employment: 'active', start_date: '2024-02-01' });
  assert.deepEqual(keys(old), ['failure_to_report']);
  assert.equal(courseView(old, 'hipaa', [], today).state, 'not_recorded');
  assert.equal(courseProgress(old, [done('hipaa', '2024-04-01')], today).done, 1);
  assert.equal(takesCourses(person({ job_title: null })), false);
});

test('names already on the training list are recognised', () => {
  for (const c of COURSES) assert.equal(courseFromName(c.label), c.key);
  assert.equal(courseFromName("Danielle's Law 2026"), 'danielles_law');
  assert.equal(courseFromName('Prevention of Abuse, Neglect, and Exploitation'), 'pane');
  assert.equal(courseFromName('CPR and First Aid'), null);
});

const id = 'e0000000-0000-4000-8000-000000000006';
const form = (f) => { const d = new FormData(); for (const [k, v] of Object.entries(f)) d.set(k, v); return d; };
function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)) }; };
  const { saveCourses, saveTraining } = loadTs('app/(dashboard)/dashboard/people/actions.ts', {
    'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() },
  });
  const read = async (course) => (await db().from('trainings').select('*').eq('employee_id', id)).data
    .filter((t) => t.course === course).map((t) => [t.completed_on, t.expires_on, t.status]).sort();
  const person = async () => (await db().from('employees').select('*').eq('id', id).maybeSingle()).data;
  return { saveCourses, saveTraining, read, person };
}

test('saving, correcting, clearing and doing one again', async () => {
  const { saveCourses, saveTraining, read, person: who } = setup();
  const now = officeDay();
  assert.equal((await saveCourses(id, form({ state_courses: 'yes', c_hipaa: addDays(now, -30), c_fire: addDays(now, -360) }))).ok, true);
  assert.equal((await who()).state_courses, true);
  assert.deepEqual(await read('hipaa'), [[addDays(now, -30), null, 'complete']]);

  // A corrected date changes the same record. This year's course is a new one, and last year's stays.
  await saveCourses(id, form({ c_hipaa: addDays(now, -31), c_fire: now }));
  assert.deepEqual(await read('hipaa'), [[addDays(now, -31), null, 'complete']]);
  assert.deepEqual((await read('fire')).map((r) => r[0]), [addDays(now, -360), now]);
  assert.equal((await who()).state_courses, null);

  await saveCourses(id, form({ c_hipaa: '' }));
  assert.deepEqual(await read('hipaa'), [[null, null, 'assigned']]);
  await saveCourses(id, form({ c_hipaa: now }));
  assert.equal((await read('hipaa')).length, 1, 'the cleared record is used again');

  assert.equal((await saveTraining(id, null, form({ name: 'Danielle’s Law', status: 'complete', completed_on: now }))).ok, true);
  assert.equal((await read('danielles_law')).length, 1);

  for (const bad of [{ c_hipaa: addDays(now, 1) }, { c_hipaa: '2026-02-31' }, { c_hipaa: '0026-01-01' }, { state_courses: 'maybe' }]) {
    assert.equal((await saveCourses(id, form(bad))).ok, false, JSON.stringify(bad));
  }
  assert.equal((await saveCourses('nope', form({}))).ok, false);
  assert.equal((await setup('leadership').saveCourses(id, form({ c_hipaa: now }))).ok, false);
});
