'use client';

import { useState, useTransition } from 'react';
import { ChevronRight, GraduationCap, ListTree, Loader2, Lock, Pencil, Plus } from 'lucide-react';
import { removeType, saveType } from '@/app/(dashboard)/dashboard/training/actions';
import { COURSES, COURSE_GROUPS } from '@/lib/crm/courses';
import { addDays } from '@/lib/crm/cds';
import { OTHER, RENEWS, categoriesOf, groupOf, groupOrder, renewsText, trainingState, type TrainingRow, type TrainingType } from '@/lib/crm/training-list';
import { Card, CardHead, Empty, Pill } from '@/components/crm/ui';
import { STATE_TONE } from '@/lib/crm/training-list';
import RemoveButton from '@/components/crm/RemoveButton';
import { CategoryFields, TrainingForm, TrainingLine, type Person } from '@/components/crm/TrainingRecords';
import { FIELD, LABEL, PRIMARY, SECONDARY, Saved } from '@/components/crm/form';

export type BoardRow = TrainingRow & { who: string };

/** The button at the top of the Training page. */
export function AddTraining({ types, people, today }: { types: TrainingType[]; people: Person[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  return (
    <Card>
      <CardHead title="Add a training" sub="Pick one from the list or type a new one, then choose who it is for" icon={Plus} />
      {open
        ? <TrainingForm row={null} types={types} people={people} today={today} done={(text) => { setOpen(false); setSaid(text ?? null); }} />
        : (
          <div className="flex flex-wrap items-center gap-3 p-5">
            <button type="button" onClick={() => { setOpen(true); setSaid(null); }} className={PRIMARY}><Plus className="h-4 w-4" /> Add a training</button>
            <a href="#training-list" className={SECONDARY}><ListTree className="h-3.5 w-3.5" /> See the categories</a>
            <Saved result={said ? { ok: true, text: said } : null} />
          </div>
        )}
    </Card>
  );
}

/** Every record, sorted into its category. */
export function TrainingBoard({ rows, types, people, canWrite, today }: { rows: BoardRow[]; types: TrainingType[]; people: Person[]; canWrite: boolean; today: string }) {
  const [group, setGroup] = useState('');
  const [who, setWho] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const all = groupOrder(types).map((g) => ({ g, mine: rows.filter((r) => groupOf(r, types) === g) })).filter((x) => x.mine.length > 0);
  const shown = all.filter((x) => !group || x.g === group).map((x) => ({ g: x.g, mine: x.mine.filter((r) => !who || r.employee_id === who) })).filter((x) => x.mine.length > 0);
  const names = [...new Map(rows.map((r) => [r.employee_id, r.who]))].sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <Card>
      <CardHead title="Training records by category" sub={`${rows.length} ${rows.length === 1 ? 'record' : 'records'}`} icon={GraduationCap} />
      {rows.length === 0 ? <div className="p-5"><Empty>No training records yet.</Empty></div> : (
        <>
          <div className="grid gap-4 border-b border-slate-100 p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="tb-group" className={LABEL}>Category</label>
              <select id="tb-group" value={group} onChange={(e) => setGroup(e.target.value)} className={FIELD}>
                <option value="">All categories</option>
                {all.map((x) => <option key={x.g} value={x.g}>{x.g} ({x.mine.length})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="tb-who" className={LABEL}>Person</label>
              <select id="tb-who" value={who} onChange={(e) => setWho(e.target.value)} className={FIELD}>
                <option value="">Everyone</option>
                {names.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
          </div>
          {shown.length === 0 && <div className="p-5"><Empty>Nothing recorded for that choice.</Empty></div>}
          <div className="divide-y divide-slate-100">
            {shown.map(({ g, mine }) => {
              const states = mine.map((r) => trainingState(r, today, addDays(today, 60)));
              const n = (s: string) => states.filter((x) => x === s).length;
              return (
                <details key={g} open={open[g] ?? (!!group || !!who || mine.length <= 6)} onToggle={(e) => { const is = e.currentTarget.open; setOpen((o) => (o[g] === is ? o : { ...o, [g]: is })); }} className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition group-open:rotate-90" aria-hidden />
                    <span className="min-w-0 flex-1 text-sm font-bold text-navy-deep">{g}</span>
                    {n('expired') > 0 && <Pill tone={STATE_TONE.expired}>{n('expired')} expired</Pill>}
                    {n('soon') > 0 && <Pill tone={STATE_TONE.soon}>{n('soon')} running out</Pill>}
                    <span className="text-xs text-slate-600">{n('complete') + n('soon')} of {mine.length} complete</span>
                  </summary>
                  <ul className="divide-y divide-slate-100 border-t border-slate-100">
                    {mine.map((r) => <li key={r.id}><TrainingLine row={r} types={types} who={r.who} people={people} canWrite={canWrite} today={today} /></li>)}
                  </ul>
                </details>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}

function TypeForm({ type, types, done }: { type: TrainingType | null; types: TrainingType[]; done: (said?: string) => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const id = `ty-${type?.id ?? 'new'}`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          const r = await saveType(type?.id ?? null, fd);
          if (r.ok) done(r.message ?? 'Saved.'); else setError(r.error);
        });
      }}
      className="space-y-4 bg-slate-50 px-5 py-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-name`} className={LABEL}>Training</label>
          <input id={`${id}-name`} name="name" required maxLength={160} defaultValue={type?.name} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`${id}-renews`} className={LABEL}>Renewed</label>
          <select id={`${id}-renews`} name="renews" defaultValue={type?.renews_months ?? ''} className={FIELD}>
            {RENEWS.map(([m, label]) => <option key={label} value={m ?? ''}>{label}</option>)}
          </select>
        </div>
        <CategoryFields id={id} types={types} value={type?.category ?? OTHER} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>{pending && <Loader2 className="h-4 w-4 animate-spin" />} {type ? 'Save changes' : 'Add to the list'}</button>
        <button type="button" onClick={() => done()} className={SECONDARY}>Cancel</button>
        <Saved result={error ? { ok: false, text: error } : null} />
      </div>
    </form>
  );
}

/** Which trainings MMD gives and the category each one is in. */
export function TrainingList({ types, used, canWrite }: { types: TrainingType[]; used: Record<string, number>; canWrite: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const live = types.filter((t) => !t.archived_at);
  const gone = types.filter((t) => t.archived_at);
  const done = (text?: string) => { setOpen(null); setSaid(text ?? null); };
  const count = (key: string) => `${used[key] ?? 0} ${used[key] === 1 ? 'record' : 'records'}`;
  return (
    <Card>
      <div id="training-list" className="scroll-mt-20" />
      <CardHead title="Training list and categories" sub="Moving a training to another category moves everyone’s records with it" icon={ListTree} />
      {canWrite && (open === 'new'
        ? <TypeForm type={null} types={live} done={done} />
        : (
          <div className="flex flex-wrap items-center gap-3 px-5 py-4">
            <button type="button" onClick={() => { setOpen('new'); setSaid(null); }} className={SECONDARY}><Plus className="h-3.5 w-3.5" /> Add to the list</button>
            <Saved result={said ? { ok: true, text: said } : null} />
          </div>
        ))}
      {categoriesOf(live).map((c) => {
        const mine = live.filter((t) => t.category === c);
        return (
          <section key={c} className="border-t border-slate-100">
            <h3 className="bg-slate-50/60 px-5 py-2.5 text-xs font-bold text-slate-700">{c}</h3>
            {mine.length === 0 ? <p className="px-5 py-3 text-xs text-slate-500">Nothing here yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {mine.map((t) => (
                  <li key={t.id}>
                    {open === t.id ? <TypeForm type={t} types={live} done={done} /> : (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
                        <div className="min-w-0 flex-1 basis-56">
                          <p className="text-sm font-semibold text-navy-deep">{t.name}</p>
                          <p className="mt-0.5 text-xs text-slate-600">{renewsText(t.renews_months)} · {count(t.id)}</p>
                        </div>
                        {canWrite && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => { setOpen(t.id); setSaid(null); }} className={SECONDARY} aria-label={`Move or edit ${t.name}`}><Pencil className="h-3.5 w-3.5" /> Move or edit</button>
                            <RemoveButton what={`${t.name} from the list`} ask="It leaves the list. Records people already have stay." onRemove={() => removeType(t.id)} />
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {gone.length > 0 && (
        <details className="border-t border-slate-100 px-5 py-3 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-700">Off the list ({gone.length})</summary>
          <ul className="mt-2 space-y-2">
            {gone.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 text-slate-700">
                <span className="min-w-0 flex-1">{t.name} <span className="text-xs text-slate-500">{count(t.id)}</span></span>
                {canWrite && <button type="button" disabled={pending} onClick={() => start(async () => { const r = await removeType(t.id, true); setSaid(r.ok ? 'It is back on the list.' : r.error); })} className={SECONDARY}>Put it back</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="border-t border-slate-100 px-5 py-4 text-sm">
        <summary className="flex cursor-pointer flex-wrap items-center gap-2 font-semibold text-navy-deep"><Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden /> State courses ({COURSES.length}), grouped by when they are due</summary>
        <p className="mt-2 text-xs text-slate-600">The state sets these and their deadlines, so they stay in these groups. You can still add or remove one for a person above.</p>
        <div className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {COURSE_GROUPS.map((g) => (
            <div key={String(g.days)}>
              <p className="text-xs font-bold text-slate-700">{g.title}</p>
              <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                {COURSES.filter((c) => c.days === g.days).map((c) => <li key={c.key}>{c.label}{c.yearly && ', every year'} · {count(c.key)}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </Card>
  );
}
