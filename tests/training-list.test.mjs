import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

/** The training list, its categories, and adding, moving and removing records against a pretend database. */

const { addDays, officeDay } = loadTs('lib/crm/cds.ts');
const { COURSES } = loadTs('lib/crm/courses.ts');
const { addMonths, categoriesOf, groupOf, groupOrder, trainingState } = loadTs('lib/crm/training-list.ts');
const id = (n) => `e0000000-0000-4000-8000-00000000000${n}`;
const form = (f) => { const d = new FormData(); for (const [k, v] of Object.entries(f)) for (const x of [v].flat()) d.append(k, x); return d; };

test('categories', () => {
  const types = [{ id: 'a', name: 'x', category: 'Boats' }, { id: 'b', name: 'y', category: 'Medication' }];
  const all = categoriesOf(types);
  assert.equal(all.at(-1), 'Everything else');
  assert.equal(all.filter((c) => c === 'Boats' || c === 'Medication').length, 2);
  assert.equal(groupOf({ course: null, type_id: 'a' }, types), 'Boats');
  assert.equal(groupOf({ course: null, type_id: 'gone' }, types), 'Everything else');
  for (const c of COURSES) assert.ok(groupOrder(types).includes(groupOf({ course: c.key, type_id: null }, types)), c.key);
  assert.equal(new Set(groupOrder(types)).size, groupOrder(types).length);
});

test('renewal dates and states', () => {
  assert.equal(addMonths('2026-12-30', 12), '2027-12-30');
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  const s = (status, expires_on) => trainingState({ status, expires_on }, '2026-12-30', '2027-02-28');
  assert.deepEqual([s('complete', null), s('complete', '2027-02-28'), s('complete', '2026-12-29'), s('assigned', null), s('expired', null)], ['complete', 'soon', 'expired', 'assigned', 'expired']);
});

function setup(role = 'ops') {
  const jar = new Map();
  const cookies = { get: (n) => (jar.has(n) ? { value: jar.get(n) } : undefined), set: (n, v) => jar.set(n, v), delete: (n) => jar.delete(n) };
  const { pretendClient } = loadTs('../tests/pretend-db/client.ts');
  const db = () => { const c = pretendClient(cookies); return { ...c, rpc: async (name) => (name === 'mmd_role' ? { data: role, error: null } : c.rpc(name)) }; };
  const stubs = { 'next/cache': { revalidatePath: () => {} }, '@/lib/supabase/server': { createClient: async () => db() } };
  const api = { ...loadTs('app/(dashboard)/dashboard/people/actions.ts', stubs), ...loadTs('app/(dashboard)/dashboard/training/actions.ts', stubs) };
  const rows = async (name) => (await db().from('trainings').select('*')).data.filter((t) => t.name === name);
  const types = async () => (await db().from('training_types').select('*')).data;
  return { ...api, rows, types };
}

test('one training for several people, and nobody twice', async () => {
  const { addTraining, rows, types } = setup();
  const add = (over = {}) => addTraining(form({ people: [id(6), id(7)], pick: 'new', name: 'Boat safety', category: 'new', new_category: 'Boats', status: 'assigned', ...over }));
  assert.match((await add()).message, /^Added for 2 people\./);
  const [type] = (await types()).filter((t) => t.name === 'Boat safety');
  assert.equal(type.category, 'Boats');
  assert.match((await addTraining(form({ people: [id(5), id(6)], pick: type.id }))).message, /^Added for 1 person\. 1 person already had it\./);
  assert.equal((await rows('Boat safety')).length, 3);
  assert.equal((await types()).filter((t) => /boat safety/i.test(t.name)).length, 1);

  assert.equal((await add({ people: [] })).ok, false);
  assert.equal((await add({ people: ['nope'] })).ok, false);
  assert.equal((await add({ name: '' })).ok, false);
  assert.equal((await add({ name: 'For 123-45-6789' })).ok, false);
  assert.equal((await add({ status: 'complete' })).ok, false, 'needs a date');
  assert.equal((await addTraining(form({ people: id(6), pick: 'course:nope' }))).ok, false);
});

test('a state course is never put on the list, and yearly ones get a date', async () => {
  const { addTraining, saveType, rows, types } = setup();
  const now = officeDay();
  await addTraining(form({ people: id(5), pick: 'course:fire', completed_on: now }));
  await addTraining(form({ people: id(5), pick: 'new', name: 'HIPAA refresher', completed_on: now }));
  const [fire] = await rows('Fire Evacuation and Emergency Procedures');
  assert.deepEqual([fire.course, fire.status, fire.type_id], ['fire', 'complete', null]);
  assert.equal(fire.expires_on.slice(0, 4), String(Number(now.slice(0, 4)) + 1));
  assert.equal((await rows('HIPAA refresher'))[0].course, 'hipaa');
  assert.equal((await types()).length, 0);
  assert.match((await saveType(null, form({ name: 'HIPAA', category: 'Medication' }))).error, /state course/);
});

test('moving a record to the right person, and removing one', async () => {
  const { addTraining, saveTraining, removeTraining, rows } = setup();
  await addTraining(form({ people: id(6), pick: 'new', name: 'Boat safety' }));
  let [r] = await rows('Boat safety');
  assert.equal((await saveTraining(id(6), r.id, form({ person: id(7), pick: r.type_id, status: 'in_progress' }))).ok, true);
  [r] = await rows('Boat safety');
  assert.deepEqual([r.employee_id, r.status], [id(7), 'in_progress']);
  assert.equal((await setup('leadership').removeTraining(r.id)).ok, false);
  assert.equal((await removeTraining(r.id)).ok, true);
  assert.equal((await removeTraining(r.id)).ok, false);
  assert.equal((await rows('Boat safety')).length, 0);
});

test('moving, renaming and taking a training off the list', async () => {
  const { addTraining, saveType, removeType, rows, types } = setup();
  const now = officeDay();
  assert.equal((await saveType(null, form({ name: 'Boat safety', category: 'Job skills', renews: '24' }))).ok, true);
  assert.match((await saveType(null, form({ name: 'boat SAFETY', category: 'Medication' }))).error, /already on the list, under Job skills/);
  const [t] = await types();
  await addTraining(form({ people: id(6), pick: t.id, completed_on: now }));
  assert.equal((await rows('Boat safety'))[0].expires_on, addMonths(now, 24));

  assert.equal((await saveType(t.id, form({ name: 'Boat safety, part 1', category: 'new', new_category: 'Boats' }))).ok, true);
  assert.deepEqual((await types()).map((x) => [x.name, x.category, x.renews_months]), [['Boat safety, part 1', 'Boats', null]]);
  assert.equal((await rows('Boat safety, part 1')).length, 1, 'the record follows the name');
  assert.equal((await saveType(t.id, form({ name: 'x', category: 'new' }))).ok, false);
  assert.equal((await saveType(null, form({ name: 'x', renews: '7' }))).ok, false);

  assert.equal((await removeType(t.id)).ok, true);
  assert.ok((await types())[0].archived_at);
  assert.equal((await rows('Boat safety, part 1')).length, 1, 'their record stays');
  assert.match((await saveType(null, form({ name: 'Boat safety, part 1', category: 'Job skills' }))).message, /back/);
  assert.equal((await types()).length, 1);
  assert.equal((await setup('viewer').removeType(t.id)).ok, false);
});
