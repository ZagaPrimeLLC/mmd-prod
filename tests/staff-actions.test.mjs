import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

/** The real actions against a pretend database, so no real one is needed. */
function setup({ role = 'admin' } = {}) {
  const jar = new Map();
  const cookies = {
    get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined),
    set: (n, v) => jar.set(n, v),
    delete: (n) => jar.delete(n),
  };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => {
    const c = pretendClient(cookies);
    return { ...c, rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)) };
  };
  const paths = [];
  const actions = loadTs('app/(dashboard)/dashboard/people/actions.ts', {
    'next/cache': { revalidatePath: (p) => paths.push(p) },
    '@/lib/supabase/server': { createClient: async () => db() },
  });
  const all = async (table, columns = '*') => (await db().from(table).select(columns)).data;
  return { ...actions, all, db, jar, paths };
}
const form = (fields) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const id = (n) => `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const { officeDay, addDays } = loadTs('lib/crm/cds.ts');
const today = officeDay();

test('only admin and ops can write', async () => {
  for (const role of ['leadership', 'viewer', null]) {
    const api = setup({ role });
    for (const r of [
      await api.saveEmployee(null, form({ full_name: 'New Example', job_title: 'DSP', employment: 'active' })),
      await api.saveCds(id(1), form({ prior_login: 'yes' })),
      await api.quickCds([id(1)], 'granted'),
      await api.saveTraining(id(1), null, form({ name: 'CPR' })),
      await api.importStaff([{ full_name: 'New Example' }]),
      await api.runCdsCheck(),
      await api.removeExamples(),
    ]) assert.equal(r.ok, false);
    assert.equal(api.jar.size, 0);
  }
  assert.equal((await setup({ role: 'ops' }).removeExamples()).ok, false);
});

test('adding and editing a person', async () => {
  const api = setup();
  const base = { full_name: 'New Example', job_title: 'DSP', employment: 'active', email: 'NEW@example.com' };
  const added = await api.saveEmployee(null, form(base));
  assert.equal(added.ok, true);
  assert.equal((await api.saveEmployee(null, form(base))).ok, false, 'same email twice');
  assert.match((await api.saveEmployee(added.id, form({ ...base, employment: 'inactive' }))).error, /last day/);
  assert.equal((await api.saveEmployee(added.id, form({ ...base, employment: 'inactive', ended_on: today }))).ok, true);
  const row = (await api.all('employees')).find((e) => e.id === added.id);
  assert.equal(row.email, 'new@example.com');
  assert.equal(row.ended_on, today);
  assert.match((await api.saveEmployee(null, form({ ...base, email: '', full_name: 'A 123-45-6789' }))).error, /Social Security/);
  assert.equal((await api.saveEmployee(id(99), form({ ...base, email: '' }))).ok, false);
});

test('CDS facts: no future dates, no learner IDs, and a request implies a login', async () => {
  const api = setup();
  assert.equal((await api.saveCds(id(1), form({ requested_on: addDays(today, 1) }))).ok, false);
  assert.match((await api.saveCds(id(1), form({ other_agency: 'jsmith1234' }))).error, /learner ID/);
  assert.equal((await api.saveCds(id(1), form({ requested_on: today }))).ok, true);
  assert.equal((await api.all('cds_access')).find((a) => a.employee_id === id(1)).prior_login, 'yes');
});

test('a quick update keeps what was already recorded', async () => {
  const api = setup();
  const before = (await api.all('cds_access')).find((a) => a.employee_id === id(3));
  assert.equal((await api.quickCds([id(3)], 'granted')).ok, true);
  const after = (await api.all('cds_access')).find((a) => a.employee_id === id(3));
  assert.deepEqual(after, { ...before, granted_on: today });
  assert.equal((await api.quickCds([id(3)], 'constructor')).ok, false);
  assert.equal((await api.quickCds(['nope'], 'granted')).ok, false);
});

test('training can be added and edited, and only on that person', async () => {
  const api = setup();
  assert.equal((await api.saveTraining(id(1), null, form({ name: 'CPR', status: 'complete' }))).ok, false, 'needs a date');
  assert.equal((await api.saveTraining(id(1), null, form({ name: 'CPR', status: 'assigned', completed_on: today }))).ok, true);
  const row = (await api.all('trainings')).find((t) => t.employee_id === id(1));
  assert.equal(row.status, 'complete');
  assert.equal((await api.saveTraining(id(2), row.id, form({ name: 'Moved' }))).ok, false);
  assert.equal((await api.saveTraining(id(1), row.id, form({ name: 'CPR and First Aid', completed_on: today }))).ok, true);
});

test('import adds, updates without erasing, and reports bad rows', async () => {
  const api = setup();
  const r = await api.importStaff([
    { full_name: 'New Example', phone: '7325550199', prior_login: 'Yes' },
    { full_name: 'Avery Example', email: 'avery@example.com', job_title: 'Program Manager' },
    { full_name: 'Bad Example', start_date: 'soon' },
    { full_name: 'New Example', phone: '(732) 555-0199', prior_login: 'No' },
  ]);
  assert.deepEqual(r.summary, { added: 1, updated: 2, errors: [{ row: 3, error: '"soon" is not a date we can read. Use 12/01/2026.' }] });
  const people = await api.all('employees', '*, cds_access(*)');
  const avery = people.find((p) => p.id === id(1));
  assert.equal(avery.job_title, 'Program Manager');
  assert.equal(avery.phone, '732 555 0101');
  assert.equal(avery.employment, 'onboarding', 'a blank status leaves it alone');
  assert.equal(people.filter((p) => p.full_name === 'New Example').length, 1);
  assert.equal(people.find((p) => p.full_name === 'New Example').cds_access.prior_login, 'no');
});

test('the daily check updates one card with counts and no names, and closes it when clear', async () => {
  const api = setup();
  const card = async () => (await api.all('tasks')).filter((t) => t.source_key === 'cds_check');
  assert.equal((await api.runCdsCheck()).ok, true);
  assert.match((await card())[0].title, /5 people/);
  const kelvin = (await api.all('profiles')).find((p) => p.display_name.startsWith('Kelvin'));
  assert.equal((await card())[0].owner_id, kelvin.id);
  assert.doesNotMatch(JSON.stringify(await card()), /Avery|Blake|Casey|Harper/);
  for (const [n, action] of [[1, 'no_login'], [5, 'no_login'], [2, 'requested'], [3, 'granted'], [8, 'removal_requested']]) await api.quickCds([id(n)], action);
  assert.match((await api.runCdsCheck()).message, /Nothing is due/);
  assert.deepEqual((await card()).map((c) => c.stage), ['done']);
  await api.saveCds(id(1), form({}));
  await api.runCdsCheck();
  assert.deepEqual((await card()).map((c) => [c.stage, c.title]), [['todo', 'CDS follow ups due: 1 person']]);
});

test('the check, the due list and the board card agree after every change', async () => {
  const api = setup();
  const { cdsAlert, checkSummary } = loadTs('lib/crm/cds.ts');
  const agree = async (step) => {
    const alerts = (await api.all('employees', '*, cds_access(*)')).map((p) => cdsAlert(p, p.cds_access, today)).filter(Boolean);
    const late = alerts.filter((a) => a.late).length;
    // The card has to be right before anybody presses the button.
    const card = async () => (await api.all('tasks')).find((t) => t.source_key === 'cds_check');
    const title = `CDS follow ups due: ${alerts.length} ${alerts.length === 1 ? 'person' : 'people'}`;
    const right = async () => {
      const c = await card();
      if (alerts.length === 0) assert.equal(c.stage, 'done', step);
      else { assert.equal(c.title, title, step); assert.notEqual(c.stage, 'done', step); assert.match(c.notes, new RegExp(`Late: ${late}\\n`), step); }
    };
    await right();
    for (let run = 1; run <= 2; run++) {
      assert.equal((await api.runCdsCheck()).message, checkSummary(alerts.length, late, true), `${step}, run ${run}`);
      await right();
    }
    return alerts.length;
  };
  assert.equal(await agree('as opened'), 5);
  await api.quickCds([id(1)], 'has_login');
  assert.equal(await agree('has a login'), 5);
  await api.quickCds([id(1)], 'requested');
  assert.equal(await agree('requested'), 4);
  await api.saveEmployee(null, form({ full_name: 'New Example', job_title: 'DSP', employment: 'active', approved_on: today }));
  assert.equal(await agree('someone added'), 5);
  await api.importStaff([{ full_name: 'Listed Example', start_date: today }]);
  assert.equal(await agree('import'), 6);
  await api.removeExamples();
  assert.equal(await agree('examples removed'), 2);
  await api.quickCds((await api.all('employees')).map((p) => p.id), 'no_login');
  assert.equal(await agree('all clear'), 0);
  loadTs('../tests/pretend-db/store.ts').clear({ delete: (n) => api.jar.delete(n) });
  assert.equal(await agree('started over'), 5);
});

test('the line beside the button follows the list, not the last answer', async () => {
  const React = (await import('react')).default;
  const seen = [];
  // A tiny stand in for React's state, so the real component can be called twice.
  const state = [];
  let i = 0;
  const { RunCheck } = loadTs('components/crm/CdsActions.tsx', {
    react: { ...React, useState: (v) => { const k = i++; if (!(k in state)) state[k] = v; return [state[k], (n) => { state[k] = n; }]; }, useTransition: () => [false, (f) => { seen.push(f()); }] },
    'lucide-react': { Check: 'i', Copy: 'i', Loader2: 'i', RefreshCw: 'i' },
    '@/app/(dashboard)/dashboard/people/actions': { runCdsCheck: async () => ({ ok: true, card: true, message: 'Checked. Nothing is due today.' }) },
  });
  const render = (props) => { i = 0; const [button, line] = RunCheck(props).props.children; return { button, text: line.props.children }; };
  const first = render({ due: 0, late: 0 });
  first.button.props.onClick();
  await Promise.all(seen);
  assert.equal(render({ due: 0, late: 0 }).text, 'Checked. Nothing is due today.');
  assert.equal(render({ due: 4, late: 1 }).text, 'Checked. 4 due, 1 late. The card on the Operations board is up to date.');
});

test('removing the examples leaves anyone who is not an example', async () => {
  const api = setup();
  await api.importStaff([{ full_name: 'Kept Person' }]);
  assert.equal((await api.all('employees')).find((e) => e.full_name === 'Kept Person').job_title, '', 'a job title is never made up');
  assert.match((await api.removeExamples()).message, /^8 example records/);
  assert.deepEqual((await api.all('employees')).map((e) => e.full_name), ['Kept Person']);
  assert.equal((await api.all('trainings')).length, 0);
});

test('a full sized import works, and rows that cannot be saved are reported', async () => {
  const api = setup();
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ full_name: `Person ${i} Example`, phone: `732555${String(1000 + i)}`, prior_login: 'Yes' }));
  const some = await api.importStaff(rows(60));
  assert.equal(some.summary.errors.length, 0);
  const many = await api.importStaff(rows(300).map((r, i) => ({ ...r, full_name: `Other ${i}`, phone: `848555${1000 + i}` })));
  assert.match(many.summary.errors.at(-1).error, /pretend database is full/);
  for (const v of api.jar.values()) assert.ok(v.length <= 3200);
});
