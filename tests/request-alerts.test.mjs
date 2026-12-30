import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** What an alert says, where it opens, and when a request counts as late. */

const { alertMail } = loadTs('lib/crm/alert-mail.ts');
const { alertHref, alertTitle, replyLate, replySummary, waited } = loadTs('lib/crm/alerts.ts');
const KINDS = ['request', 'booking', 'application', 'unanswered', 'license'];
const at = (s) => new Date(s);

test('every alert has words and a page inside the CRM', () => {
  for (const kind of KINDS) for (const n of [1, 3]) {
    assert.ok(alertTitle(kind, n).length > 5);
    assert.match(alertHref(kind, null), /^\/dashboard\//);
  }
  assert.equal(alertTitle('application', 3), '3 new job applications');
  assert.equal(alertHref('request', 'abc'), '/dashboard/inbox?r=abc');
});

test('the email links to the CRM and carries no record id', () => {
  for (const kind of KINDS) {
    const { subject, text } = alertMail([{ kind, n: 2 }], 'https://crm.example');
    assert.match(text, /https:\/\/crm\.example\/dashboard\//);
    assert.doesNotMatch(subject + text, /\?r=|[\u2013\u2014]/);
  }
});

test('a request is late one business day later, New Jersey time', () => {
  const tue = '2026-12-29T15:00:00Z'; // Tuesday 10 AM
  assert.equal(replyLate(tue, at('2026-12-30T14:59:00Z')), false);
  assert.equal(replyLate(tue, at('2026-12-30T15:01:00Z')), true);
  const fri = '2027-01-08T21:00:00Z'; // Friday 4 PM: due Monday 4 PM
  assert.equal(replyLate(fri, at('2027-01-11T20:59:00Z')), false);
  assert.equal(replyLate(fri, at('2027-01-11T21:01:00Z')), true);
  const lateNight = '2026-12-30T03:30:00Z'; // still Tuesday 10:30 PM in New Jersey
  assert.equal(replyLate(lateNight, at('2026-12-31T03:00:00Z')), false);
  assert.equal(replyLate(lateNight, at('2026-12-31T04:00:00Z')), true);
});

test('the summary counts what waits and finds the usual reply time', () => {
  const now = at('2026-12-30T18:00:00Z');
  const s = replySummary([
    { status: 'new', created_at: '2026-12-30T17:00:00Z' },
    { status: 'requested', created_at: '2026-12-28T17:00:00Z' },
    { status: 'contacted', created_at: '2026-12-29T10:00:00Z', answered_at: '2026-12-29T12:00:00Z' },
    { status: 'closed', created_at: '2026-12-29T10:00:00Z', answered_at: '2026-12-29T14:00:00Z' },
    { status: 'closed', created_at: '2026-12-01T10:00:00Z', answered_at: null },
  ], now);
  assert.deepEqual(s, { waiting: 2, late: 1, answered: 2, usual: 3 * 36e5 });
  assert.equal(replySummary([], now).usual, null);
  assert.equal(waited(20_000), '1 minute');
  assert.equal(waited(3 * 36e5), '3 hours');
  assert.equal(waited(50 * 36e5), '2 days');
});

test('making a card does not count as a reply', async () => {
  const saved = [];
  const rows = { inquiries: { id: 'i1', name: 'Example', status: 'new', owner_id: null } };
  const query = (table) => {
    const q = { select: () => q, eq: () => q, single: async () => ({ data: rows[table] ?? { id: 't1' }, error: null }), insert: () => q,
      update: (v) => { saved.push([table, v]); return q; }, then: (ok) => ok({ data: null, error: null }) };
    return q;
  };
  const { inquiryToTask } = loadTs('app/(dashboard)/dashboard/inbox/actions.ts', {
    'next/cache': { revalidatePath: () => {} },
    '@/lib/supabase/server': { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) }, rpc: async () => ({ data: 'ops' }), from: query }) },
  });
  assert.equal((await inquiryToTask('i1', 'b1')).ok, true);
  assert.deepEqual(saved, [['inquiries', { owner_id: 'me' }]]);
});
