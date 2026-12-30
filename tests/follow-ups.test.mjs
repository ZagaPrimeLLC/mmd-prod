import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** When to get back to someone, and noting a contact against a pretend database. */

const { addDays, addBusinessDays, officeDay } = loadTs('lib/crm/cds.ts');
const rules = loadTs('lib/crm/follow-ups.ts');
const { STAGES } = loadTs('lib/pipeline.ts');

test('every open stage has a next date, and finished ones have none', () => {
  const day = '2026-12-31'; // a Thursday
  for (const s of STAGES) assert.equal(rules.afterStage('application', s.key, day) === null, ['completed', 'archived'].includes(s.key), s.key);
  assert.equal(rules.afterStage('application', 'screening', day), '2027-01-04', 'weekends are skipped');
  assert.equal(rules.afterStage('inquiry', 'converted', day), null);
  assert.equal(rules.afterContact('application', 'screening', 'no_answer', day), '2027-01-01');
  assert.equal(rules.afterContact('application', 'archived', 'no_answer', day), null);
});

test('late, today, coming up and no date', () => {
  const g = (follow_up_on) => rules.followGroup({ follow_up_on }, '2027-01-05');
  assert.deepEqual(['2027-01-04', '2027-01-05', '2027-01-06', null].map(g), ['late', 'today', 'next', 'none']);
});

test('the message to copy says nothing about why they wrote', () => {
  const words = rules.followMessage('inquiry', 'Pat Example', '(732) 555 0100');
  assert.match(words, /^Hi Pat, /);
  assert.doesNotMatch(words, /care for|health|disab|medicaid|[–—]/i);
});

const APP = 'a5000000-0000-4000-8000-0000000000f1';
const ASK = 'a5000000-0000-4000-8000-0000000000f2';
function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)) }; };
  const actions = loadTs('app/(dashboard)/dashboard/follow-ups/actions.ts', {
    'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() },
  });
  const ready = Promise.all([
    db().from('applications').insert({ id: APP, stage: 'new', contact_attempts: 0, last_contact_at: null, follow_up_on: null }),
    db().from('inquiries').insert({ id: ASK, name: 'Pat Example', status: 'new' }),
  ]);
  const read = async (table, id) => (await db().from(table).select('*').eq('id', id).maybeSingle()).data;
  return { ...actions, read, ready };
}

test('noting a contact moves the stage and sets the next date', async () => {
  const s = setup(); await s.ready;
  const now = officeDay();
  assert.equal((await s.logContact('application', APP, 'call', 'no_answer')).ok, true);
  let a = await s.read('applications', APP);
  assert.deepEqual([a.stage, a.follow_up_on, a.contact_attempts], ['new', addBusinessDays(now, 1), 1]);
  assert.match((await s.logContact('application', APP, 'text', 'reached')).note, /moved to Screening/);
  a = await s.read('applications', APP);
  assert.deepEqual([a.stage, a.follow_up_on, a.contact_attempts], ['screening', addBusinessDays(now, 2), 2]);

  await s.logContact('inquiry', ASK, 'call', 'no_answer');
  assert.equal((await s.read('inquiries', ASK)).status, 'new', 'a missed call is not a reply');
  await s.logContact('inquiry', ASK, 'call', 'left_message');
  assert.equal((await s.read('inquiries', ASK)).status, 'contacted');
});

test('moving, dating and closing', async () => {
  const s = setup(); await s.ready;
  const now = officeDay();
  await s.setFollowUp('application', APP, addDays(now, 10));
  assert.equal((await s.read('applications', APP)).follow_up_on, addDays(now, 10));
  await s.closeNoAnswer('application', APP);
  let a = await s.read('applications', APP);
  assert.deepEqual([a.stage, a.follow_up_on, a.archive_reason], ['archived', null, 'No answer']);
  await s.setApplicantStage(APP, 'ready');
  a = await s.read('applications', APP);
  assert.deepEqual([a.stage, a.archive_reason], ['ready', null], 'coming back clears the reason');
  await s.closeNoAnswer('inquiry', ASK);
  assert.equal((await s.read('inquiries', ASK)).status, 'closed');
});

test('refuses what it should', async () => {
  const s = setup(); await s.ready;
  const bad = [
    s.logContact('application', 'nope', 'call', 'reached'), s.logContact('tasks', APP, 'call', 'reached'), s.logContact('application', APP, 'fax', 'reached'),
    s.setApplicantStage(APP, 'hired'), s.setFollowUp('application', APP, addDays(officeDay(), -1)), s.setFollowUp('application', APP, '2026-02-31'),
    s.logContact('application', ASK, 'call', 'reached'),
  ];
  for (const [i, r] of (await Promise.all(bad)).entries()) assert.equal(r.ok, false, String(i));
  const viewer = setup('leadership'); await viewer.ready;
  assert.equal((await viewer.setApplicantStage(APP, 'ready')).ok, false);
  assert.equal((await viewer.logContact('application', APP, 'call', 'reached')).ok, false);
});
