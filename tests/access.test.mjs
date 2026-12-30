import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** What is switched off for one person, and what the change log says. */

const a = loadTs('lib/crm/access.ts');

test('only real areas get through', () => {
  assert.deepEqual(a.cleanAreas(['staff', 'nonsense', 'requests', 'staff']), ['requests', 'staff']);
  assert.deepEqual([a.cleanAreas(null), a.cleanAreas('staff')], [[], []]);
  assert.equal(a.areaNames(['requests', 'staff']), 'website requests and staff records');
});

test('the menu and the address follow the switches', () => {
  const { navFor, shutOut, NAV } = loadTs('lib/crm/nav.ts', { 'lucide-react': {} });
  const hrefs = (role, off) => navFor(role, off).flatMap((s) => s.items.map((i) => i.href));
  assert.equal(hrefs('ops', []).length, NAV.flatMap((s) => s.items).filter((i) => i.roles.includes('ops')).length);
  const left = hrefs('ops', ['staff', 'requests', 'applicants']);
  assert.deepEqual(left.sort(), ['/dashboard', '/dashboard/activity', '/dashboard/analytics', '/dashboard/board', '/dashboard/documents', '/dashboard/jobs', '/dashboard/my-work', '/dashboard/profile', '/dashboard/reports', '/dashboard/settings', '/dashboard/systems']);
  assert.equal(shutOut('/dashboard/people/123', ['staff']), true);
  assert.equal(shutOut('/dashboard/recruitment/import', ['staff']), false);
  assert.equal(shutOut('/dashboard/board', ['staff', 'requests', 'applicants']), false);
  assert.equal(shutOut('/dashboard', ['staff']), false);
});

const row = (o) => ({ id: '1', actor_id: null, entity_id: 'x', meta: {}, created_at: '', ...o });
test('the log reads plainly', () => {
  assert.equal(a.logLine(row({ verb: 'changed', entity_type: 'employee', meta: { fields: ['employment', 'ended_on', 'phone'] } })), 'changed a staff record: status, last day, phone');
  assert.equal(a.logLine(row({ verb: 'added', entity_type: 'training' })), 'added a training record');
  assert.equal(a.logLine(row({ verb: 'invited to the team', entity_type: 'team_invite' })), 'invited to the team');
  assert.equal(a.logHref(row({ verb: 'deleted', entity_type: 'employee' })), null);
  assert.equal(a.logHref(row({ verb: 'changed', entity_type: 'employee' })), '/dashboard/people/x');
});

test('a saved change is logged by field, without what was typed', async () => {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => pretendClient(cookies);
  const id = 'a5000000-0000-4000-8000-0000000000f7';
  await db().from('employees').insert({ id, full_name: 'Pat', phone: null });
  await db().from('employees').update({ full_name: 'Pat', phone: '732 555 0100' }).eq('id', id);
  await db().from('employees').update({ phone: '732 555 0100' }).eq('id', id);
  const { data } = await db().from('activity_log').select('*').eq('entity_id', id);
  assert.deepEqual(data.map((r) => [r.verb, r.meta.fields ?? []]).sort(), [['added', []], ['changed', ['phone']]]);
  assert.doesNotMatch(JSON.stringify(data), /555/);
});
