import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** The counts on the Sources page. */

const s = loadTs('lib/crm/sources.ts');

test('one plain name for each source', () => {
  const names = [
    [null, 'Not recorded'], [{ landing_page: '/' }, 'Came straight to the site'], [{ gclid: 'x' }, 'Google ads'],
    [{ utm_source: 'google', utm_medium: 'cpc' }, 'Google ads'], [{ referrer: 'https://www.google.com/search' }, 'Google'],
    [{ referrer: 'https://m.facebook.com/' }, 'Facebook and Instagram'], [{ utm_source: 'fb', utm_medium: 'paid' }, 'Facebook and Instagram'],
    [{ utm_source: 'ig' }, 'Facebook and Instagram'], [{ referrer: 'https://www.bing.com/' }, 'Other search engines'],
    [{ referrer: 'https://paterson.example/' }, 'paterson.example'], [{ utm_source: 'z'.repeat(200) }, 'z'.repeat(40)],
  ];
  for (const [a, name] of names) assert.equal(s.channel(a), name, JSON.stringify(a));
});

const ask = (status, over = {}) => ({ status, closed_from: null, answered_at: null, service_interested: null, attribution: null, ...over });
test('requests count everyone who got at least that far', () => {
  const lines = s.requestSources([
    ask('new'), ask('contacted'), ask('qualified'), ask('converted'), ask('closed', { closed_from: 'qualified' }), ask('closed'),
    ask('converted', { service_interested: 'dsp-application' }), ask('new', { attribution: { gclid: 'x' } }),
  ]);
  assert.deepEqual(lines, [{ name: 'Not recorded', counts: [6, 4, 3, 1] }, { name: 'Google ads', counts: [1, 0, 0, 0] }]);
  assert.equal(s.total(lines, 0), 7);
});

const app = (id, stage, source, over = {}) => ({ id, stage, closed_from: null, screening_answers: {}, applicants: { source }, job_posts: { title: 'DSP', location: 'Paterson' }, ...over });
test('applicants by board and by job, to the hire', () => {
  const rows = [
    app('1', 'new', 'Indeed'), app('2', 'completed', 'Indeed'), app('3', 'archived', 'Indeed', { closed_from: 'appointment_set' }),
    app('4', 'archived', 'Website', { screening_answers: { attribution: { utm_source: 'facebook' } } }), app('5', 'ready', 'Website', { screening_answers: null, job_posts: null }),
  ];
  assert.deepEqual(s.hireSources(rows, new Set(['2'])), [
    { name: 'Indeed', counts: [3, 2, 2, 2, 1] }, { name: 'Website', counts: [1, 1, 1, 0, 0] }, { name: 'Website, from Facebook and Instagram', counts: [1, 0, 0, 0, 0] },
  ]);
  assert.deepEqual(s.hireJobs(rows, new Set(['2'])).map((l) => l.name), ['DSP, Paterson', 'No job named']);
});

const A = (n) => `a5000000-0000-4000-8000-0000000000e${n}`;
test('adding someone to the staff links the application', async () => {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => pretendClient(cookies);
  const { saveEmployee } = loadTs('app/(dashboard)/dashboard/people/actions.ts', {
    'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() },
  });
  for (const n of [1, 2]) {
    await db().from('applicants').insert({ id: A(n + 4), name: 'Pat', email: `pat${n}@example.com` });
    await db().from('applications').insert({ id: A(n), applicant_id: A(n + 4), stage: 'ready', created_at: '2026-12-01' });
  }
  const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries({ job_title: 'DSP', employment: 'onboarding', ...o })) f.set(k, v); return f; };
  const stage = async (n) => (await db().from('applications').select('*').eq('id', A(n)).maybeSingle()).data.stage;
  const first = await saveEmployee(null, form({ full_name: 'Pat One', email: 'other@example.com', application_id: A(1) }));
  assert.equal(first.ok, true, first.error);
  assert.equal(await stage(1), 'completed');
  assert.match((await saveEmployee(null, form({ full_name: 'Pat Again', application_id: A(1) }))).error, /already on the staff list/);
  assert.match((await saveEmployee(null, form({ full_name: 'Pat Nobody', application_id: A(9) }))).error, /could not be found/);
  assert.equal((await saveEmployee(null, form({ full_name: 'Pat Two', email: 'pat2@example.com' }))).ok, true);
  assert.equal(await stage(2), 'completed', 'matched on email');
});
