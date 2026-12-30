'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { saveTraining } from '@/app/(dashboard)/dashboard/people/actions';
import { addTraining, removeTraining } from '@/app/(dashboard)/dashboard/training/actions';
import { addDays, dayLabel } from '@/lib/crm/cds';
import { COURSES, COURSE_GROUPS } from '@/lib/crm/courses';
import {
  OTHER, STATE_TEXT, STATE_TONE, categoriesOf, groupOf, groupOrder, nameOf, trainingState, type TrainingRow, type TrainingType,
} from '@/lib/crm/training-list';
import { Pill } from '@/components/crm/ui';
import RemoveButton from '@/components/crm/RemoveButton';
import { FIELD, LABEL, PRIMARY, SECONDARY, Saved } from '@/components/crm/form';

export type Person = { id: string; name: string };

/** A category from the list, or a new one. */
export function CategoryFields({ id, types, value }: { id: string; types: TrainingType[]; value: string }) {
  const [category, setCategory] = useState(value);
  return (
    <>
      <div>
        <label htmlFor={`${id}-cat`} className={LABEL}>Category</label>
        <select id={`${id}-cat`} name="category" value={category} onChange={(e) => setCategory(e.target.value)} className={FIELD}>
          {categoriesOf(types).map((c) => <option key={c} value={c}>{c}</option>)}
          <option value="new">A new category</option>
        </select>
      </div>
      {category === 'new' && (
        <div>
          <label htmlFor={`${id}-newcat`} className={LABEL}>Name the new category</label>
          <input id={`${id}-newcat`} name="new_category" required maxLength={60} className={FIELD} />
        </div>
      )}
    </>
  );
}

/**
 * Adding or editing. With `people` it asks who it is for: any number of people
 * when adding, one when editing. With `person` it is for that person only.
 */
export function TrainingForm({ row, types, people, person, today, done }: {
  row: TrainingRow | null; types: TrainingType[]; people?: Person[]; person?: string; today: string; done: (said?: string) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const first = !row ? '' : row.course ? `course:${row.course}` : types.some((t) => t.id === row.type_id) ? row.type_id! : 'new';
  const [pick, setPick] = useState(first);
  const [chosen, setChosen] = useState<string[]>([]);
  const [status, setStatus] = useState(row?.status ?? 'assigned');
  const id = row?.id ?? 'new';
  const live = types.filter((t) => !t.archived_at || t.id === row?.type_id);
  const everyone = !!people && chosen.length === people.length;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        if (!row && people && chosen.length === 0) { setError('Choose who it is for.'); return; }
        start(async () => {
          if (!row && !people) fd.set('people', person!);
          const r = row ? await saveTraining(row.employee_id, row.id, fd) : await addTraining(fd);
          if (r.ok) done(r.message ?? 'Saved.'); else setError(r.error);
        });
      }}
      className="space-y-4 bg-slate-50 px-5 py-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`t-pick-${id}`} className={LABEL}>Training</label>
          <select id={`t-pick-${id}`} name="pick" required value={pick} onChange={(e) => setPick(e.target.value)} className={FIELD}>
            <option value="" disabled>Choose a training</option>
            <option value="new">Not on the list, type it</option>
            {categoriesOf(live).map((c) => {
              const mine = live.filter((t) => t.category === c);
              return mine.length > 0 && <optgroup key={c} label={c}>{mine.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>;
            })}
            {COURSE_GROUPS.map((g) => (
              <optgroup key={String(g.days)} label={`State courses: ${g.title}`}>
                {COURSES.filter((c) => c.days === g.days).map((c) => <option key={c.key} value={`course:${c.key}`}>{c.label}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        {row && people ? (
          <div>
            <label htmlFor={`t-who-${id}`} className={LABEL}>Whose record is it?</label>
            <select id={`t-who-${id}`} name="person" defaultValue={row.employee_id} className={FIELD}>
              {!people.some((p) => p.id === row.employee_id) && <option value={row.employee_id}>Same person as now</option>}
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        ) : (
          <div>
            <label htmlFor={`t-prov-${id}`} className={LABEL}>Provider, if you know it</label>
            <input id={`t-prov-${id}`} name="provider" maxLength={120} defaultValue={row?.provider ?? ''} className={FIELD} />
          </div>
        )}
        {pick === 'new' && (
          <>
            <div className="sm:col-span-2">
              <label htmlFor={`t-name-${id}`} className={LABEL}>Name of the training</label>
              <input id={`t-name-${id}`} name="name" required maxLength={160} defaultValue={first === 'new' ? row?.name : ''} className={FIELD} />
              <p className="mt-1 text-xs text-slate-500">It joins the training list, so the next person can pick it.</p>
            </div>
            <CategoryFields id={`t-${id}`} types={live} value={OTHER} />
          </>
        )}
      </div>
      {!row && people && (
        <fieldset>
          <legend className={LABEL}>Who is it for?</legend>
          {people.length === 0 ? <p className="mt-1.5 text-sm text-slate-600">Nobody is on staff yet. Add them under Employees first.</p> : (
            <div className="mt-1.5 max-h-56 overflow-y-auto rounded-lg border border-slate-300 bg-white p-3">
              <label className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-navy-deep">
                <input type="checkbox" checked={everyone} onChange={() => setChosen(everyone ? [] : people.map((p) => p.id))} className="h-4 w-4" /> Everyone on staff
              </label>
              <div className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {people.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox" name="people" value={p.id} checked={chosen.includes(p.id)} className="h-4 w-4"
                      onChange={() => setChosen((c) => (c.includes(p.id) ? c.filter((x) => x !== p.id) : [...c, p.id]))}
                    /> {p.name}
                  </label>
                ))}
              </div>
            </div>
          )}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`t-stat-${id}`} className={LABEL}>Status</label>
          <select id={`t-stat-${id}`} name="status" value={status} onChange={(e) => setStatus(e.target.value)} className={FIELD}>
            <option value="assigned">Assigned</option>
            <option value="in_progress">In progress</option>
            <option value="complete">Complete</option>
            <option value="expired">Expired</option>
          </select>
        </div>
        <div>
          <label htmlFor={`t-done-${id}`} className={LABEL}>Completed on</label>
          <input id={`t-done-${id}`} name="completed_on" type="date" max={today} defaultValue={row?.completed_on ?? ''} onChange={(e) => { if (e.target.value && status !== 'expired') setStatus('complete'); }} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`t-exp-${id}`} className={LABEL}>Expires on</label>
          <input id={`t-exp-${id}`} name="expires_on" type="date" defaultValue={row?.expires_on ?? ''} className={FIELD} />
        </div>
      </div>
      {row && people && (
        <div className="sm:w-1/2 sm:pr-2">
          <label htmlFor={`t-prov-${id}`} className={LABEL}>Provider, if you know it</label>
          <input id={`t-prov-${id}`} name="provider" maxLength={120} defaultValue={row.provider ?? ''} className={FIELD} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} {row ? 'Save changes' : 'Add training'}
        </button>
        <button type="button" onClick={() => done()} className={SECONDARY}>Cancel</button>
        <Saved result={error ? { ok: false, text: error } : null} />
      </div>
    </form>
  );
}

export function TrainingLine({ row, types, who, people, canWrite, today }: {
  row: TrainingRow; types: TrainingType[]; who?: string; people?: Person[]; canWrite: boolean; today: string;
}) {
  const [open, setOpen] = useState(false);
  const state = trainingState(row, today, addDays(today, 60));
  const name = nameOf(row);
  if (open) return <TrainingForm row={row} types={types} people={people} person={row.employee_id} today={today} done={() => setOpen(false)} />;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-navy-deep">{name}</p>
        <p className="mt-0.5 text-xs text-slate-600">
          {who && <><Link href={`/dashboard/people/${row.employee_id}`} className="font-semibold text-navy underline decoration-slate-300 underline-offset-2">{who}</Link> · </>}
          {[row.provider, row.completed_on ? `completed ${dayLabel(row.completed_on)}` : 'not completed yet'].filter(Boolean).join(' · ')}
          {row.expires_on && <span className={state === 'expired' ? 'font-bold text-red-700' : ''}> · {state === 'expired' ? 'expired' : 'expires'} {dayLabel(row.expires_on)}</span>}
        </p>
      </div>
      <Pill tone={STATE_TONE[state]}>{STATE_TEXT[state]}</Pill>
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setOpen(true)} className={SECONDARY} aria-label={`Edit ${name}${who ? ` for ${who}` : ''}`}><Pencil className="h-3.5 w-3.5" /> Edit</button>
          <RemoveButton what={`${name}${who ? ` for ${who}` : ''}`} ask="This takes the record off their file for good." onRemove={() => removeTraining(row.id)} />
        </div>
      )}
    </div>
  );
}

/** The training card on one person's page. */
export default function TrainingRecords({ employeeId, rows, types, canWrite, today }: { employeeId: string; rows: TrainingRow[]; types: TrainingType[]; canWrite: boolean; today: string }) {
  const [adding, setAdding] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const groups = groupOrder(types).map((g) => ({ g, mine: rows.filter((r) => groupOf(r, types) === g) })).filter((x) => x.mine.length > 0);
  return (
    <div>
      {canWrite && (adding
        ? <TrainingForm row={null} types={types} person={employeeId} today={today} done={(text) => { setAdding(false); setSaid(text ?? null); }} />
        : (
          <div className="flex flex-wrap items-center gap-3 px-5 py-3">
            <button type="button" onClick={() => { setAdding(true); setSaid(null); }} className={SECONDARY}><Plus className="h-3.5 w-3.5" /> Add training</button>
            <Saved result={said ? { ok: true, text: said } : null} />
          </div>
        ))}
      {rows.length === 0 && !adding && <p className="px-5 pb-6 pt-2 text-sm text-slate-600">No training recorded yet.</p>}
      {groups.map(({ g, mine }) => (
        <section key={g} className="border-t border-slate-100">
          <h3 className="bg-slate-50/60 px-5 py-2 text-xs font-bold text-slate-600">{g}</h3>
          <ul className="divide-y divide-slate-100">
            {mine.map((r) => <li key={r.id}><TrainingLine row={r} types={types} canWrite={canWrite} today={today} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
