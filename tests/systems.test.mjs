import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** The Systems page: outside systems, how they connect, and the notes on them. */

const s = loadTs('lib/crm/systems.ts');
const [A, B, C, D] = [1, 2, 3, 4].map((n) => `5e000000-0000-4000-8000-00000000000${n}`);
const link = (to, way = 'out', what = 'Visits') => ({ to, way, what });

test('a connection counts once, from the one that sends', () => {
  const e = s.edgesOf([{ id: A, links: [link(B)] }, { id: B, links: [link(A, 'in'), link(C, 'out', 'Claims'), link('gone')] }, { id: C, links: [] }]);
  assert.deepEqual(e.map((x) => [x.n, x.from, x.to, x.what]), [[1, A, B, 'Visits'], [2, B, C, 'Claims']]);
});

test('the picture runs left to right and keeps every box inside it', () => {
  const m = s.mapOf([{ id: A, links: [link(B), link(C)] }, { id: B, links: [link(C)] }, { id: C, links: [] }, { id: D, links: [] }]);
  assert.deepEqual(m.nodes.map((n) => n.id), [A, B, C], 'one with no connection is left out');
  assert.ok(m.nodes[0].x < m.nodes[1].x && m.nodes[1].x < m.nodes[2].x);
  for (const n of m.nodes) assert.ok(n.x - m.box.w / 2 >= 0 && n.x + m.box.w / 2 <= m.width && n.y - m.box.h / 2 >= 0 && n.y + m.box.h / 2 <= m.height);
  for (const e of m.edges) assert.ok(e.my > 10 && e.my < m.height, `number ${e.n} is inside`);
  assert.equal(s.mapOf([{ id: A, links: [] }]), null);
});

test('a line that skips a column passes over the boxes in it', () => {
  const m = s.mapOf([{ id: A, links: [link(B), link(C), link(D)] }, { id: B, links: [link(D)] }, { id: C, links: [] }, { id: D, links: [] }]);
  const skip = m.edges.find((e) => e.from === A && e.to === D);
  const highest = Math.min(...m.nodes.map((n) => n.y - m.box.h / 2));
  assert.ok(skip.my < highest - 20 && skip.my > 14, `${skip.my} against ${highest}`);
});

test('two that feed each other still draw', () => {
  const m = s.mapOf([{ id: A, links: [link(B)] }, { id: B, links: [link(A)] }]);
  assert.equal(m.edges.length, 2);
  assert.ok(m.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)));
  assert.ok(m.edges.every((e) => !e.d.includes('NaN')));
});

test('logins and client numbers are caught, ordinary tips are not', () => {
  for (const v of ['password: hunter2', 'The password is Spring2027!', 'PIN 1: x PIN: 4431', 'username = kz', '123-45-6789', 'Client 012345678901']) assert.ok(s.secretIn(v), v);
  for (const v of ['Passwords expire every 90 days', 'The password is changed every 90 days', 'Call 609 588 6000 for help', 'Each person needs their own login', 'Set the filter to All']) assert.equal(s.secretIn(v), null, v);
});

test('connections from the form', () => {
  assert.deepEqual(s.cleanLinks(JSON.stringify([{ to: B, way: 'sideways', what: ' Hours ', extra: 1 }]), A), [link(B, 'out', 'Hours')]);
  for (const v of ['{', '{}', 'null', '[null]', JSON.stringify([link(A)]), JSON.stringify([link('x')]), JSON.stringify([link(B, 'out', ' ')])]) assert.equal(s.cleanLinks(v, A), null, v);
});

function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (n) => (n === 'mmd_role' ? { data: role, error: null } : c.rpc(n)) }; };
  return { db, ...loadTs('app/(dashboard)/dashboard/systems/actions.ts', { 'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() } }) };
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const ok = { name: 'ADP', url: 'https://www.adp.com/', purpose: 'Weekly pay.', color: '#1e3a8a', links: '[]' };

test('add one, connect it, write a note, put it away', async () => {
  const t = setup();
  const one = await t.saveSystem(null, form(ok));
  assert.equal(one.ok, true, one.error);
  const two = await t.saveSystem(null, form({ ...ok, name: 'Schedule', links: JSON.stringify([link(one.id, 'out', 'Hours')]) }));
  const { data } = await t.db().from('systems').select('*').order('position');
  assert.deepEqual(data.map((r) => [r.name, r.position]), [['ADP', 1], ['Schedule', 2]]);
  assert.equal(s.edgesOf(data).length, 1);
  assert.equal((await t.addNote(two.id, form({ body: 'Closes Tuesday at 10' }))).ok, true);
  const note = (await t.db().from('system_notes').select('*')).data[0];
  assert.equal(note.system_id, two.id);
  assert.equal((await t.archiveNote(note.id)).ok, true);
  assert.equal((await t.archiveSystem(one.id, true)).ok, true);
  assert.ok((await t.db().from('systems').select('*').eq('id', one.id).single()).data.archived_at);
});

test('saving or saying yes clears the please check mark', async () => {
  const t = setup();
  const { id } = await t.saveSystem(null, form(ok));
  for (const act of [() => t.confirmSystem(id), () => t.saveSystem(id, form(ok))]) {
    await t.db().from('systems').update({ to_check: true }).eq('id', id);
    assert.equal((await act()).ok, true);
    assert.equal((await t.db().from('systems').select('*').eq('id', id).single()).data.to_check, false);
  }
});

test('refuses what does not belong', async () => {
  const t = setup();
  const bad = [{ name: '' }, { url: 'http://adp.com' }, { url: 'javascript:alert(1)' }, { url: 'https://me:pw@adp.com' }, { purpose: '' }, { color: 'red' }, { links: '[{}]' },
    { does: 'password: abc123' }, { logo: 'https://evil.example/x.png' }, { logo: 'data:image/svg+xml;base64,AAAA' }, { picture: `data:image/webp;base64,${'A'.repeat(170000)}` }];
  for (const b of bad) assert.equal((await t.saveSystem(null, form({ ...ok, ...b }))).ok, false, JSON.stringify(b).slice(0, 60));
  const { id } = await t.saveSystem(null, form(ok));
  for (const body of ['', ' ', 'SSN 123-45-6789', 'pwd: x', 'Learner ID 48211234', 'verification code is 1234', 'last four 1234']) assert.equal((await t.addNote(id, form({ body }))).ok, false, body);
  const v = setup('viewer');
  for (const r of [v.saveSystem(null, form(ok)), v.confirmSystem(id), v.archiveSystem(id, true), v.addNote(id, form({ body: 'x' })), v.archiveNote(id)]) assert.equal((await r).ok, false);
});
