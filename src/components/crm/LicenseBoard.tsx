'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { BadgeCheck, Loader2, Pencil, Plus } from 'lucide-react';
import { removeLicense, saveLicense } from '@/app/(dashboard)/dashboard/licenses/actions';
import { dayLabel } from '@/lib/crm/cds';
import { LICENSE_KINDS, isDriving, licenseLabel, type License } from '@/lib/crm/licenses';
import { Card, CardHead, Empty, Pill } from '@/components/crm/ui';
import RemoveButton from '@/components/crm/RemoveButton';
import { FIELD, LABEL, PRIMARY, SECONDARY, Saved } from '@/components/crm/form';

export type LicensePick = { id: string; name: string; drives: boolean | null };
export type LicenseRow = License & { who: string; tone: string; says: string; note: string | null };

function LicenseFields({ row, people, person, kind, names, today, done }: {
  row: LicenseRow | null; people: LicensePick[]; person?: string; kind?: string; names: string[]; today: string; done: (said?: string) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [who, setWho] = useState(row?.employee_id ?? person ?? '');
  const [what, setWhat] = useState(row?.kind ?? kind ?? '');
  const id = row ? `${row.employee_id}-${row.kind.replace(/\W/g, '')}` : 'new';
  const asks = isDriving(what) && people.find((p) => p.id === who)?.drives === false;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setError(null);
        start(async () => {
          const r = await saveLicense(row && { employee_id: row.employee_id, kind: row.kind }, fd);
          if (r.ok) done(['Saved.', r.message].filter(Boolean).join(' ')); else setError(r.error);
        });
      }}
      className="space-y-4 bg-slate-50 px-5 py-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`li-who-${id}`} className={LABEL}>Who does it belong to?</label>
          <select id={`li-who-${id}`} name="person" required value={who} onChange={(e) => setWho(e.target.value)} className={FIELD}>
            <option value="" disabled>Choose a person</option>
            {row && !people.some((p) => p.id === row.employee_id) && <option value={row.employee_id}>{row.who}</option>}
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`li-kind-${id}`} className={LABEL}>License or certificate</label>
          <select id={`li-kind-${id}`} name="kind" required value={what} onChange={(e) => setWhat(e.target.value)} className={FIELD}>
            <option value="" disabled>Choose one</option>
            {LICENSE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            {names.map((n) => <option key={n} value={n}>{n}</option>)}
            <option value="other">Something else, type it</option>
          </select>
        </div>
        {what === 'other' && (
          <div className="sm:col-span-2">
            <label htmlFor={`li-name-${id}`} className={LABEL}>What is it?</label>
            <input id={`li-name-${id}`} name="name" required minLength={2} maxLength={60} placeholder="For example, CHHA certificate" className={FIELD} />
          </div>
        )}
        <div>
          <label htmlFor={`li-exp-${id}`} className={LABEL}>Expires on</label>
          <input id={`li-exp-${id}`} name="expires_on" type="date" required defaultValue={row?.expires_on} className={FIELD} />
        </div>
        <div>
          <label htmlFor={`li-seen-${id}`} className={LABEL}>Seen by the office on</label>
          <input id={`li-seen-${id}`} name="checked_on" type="date" max={today} defaultValue={row ? row.checked_on ?? '' : today} className={FIELD} />
        </div>
      </div>
      {asks && <p className="text-xs text-amber-800">They are marked as not driving for work. Saving this marks them as driving, so insurance and registration are tracked too.</p>}
      <p className="text-xs text-slate-600">Dates only. The number and the copy stay in the employee file.{!row && ' Adding one they already have records the renewal.'}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>{pending && <Loader2 className="h-4 w-4 animate-spin" />} {row ? 'Save changes' : 'Add license'}</button>
        <button type="button" onClick={() => done()} className={SECONDARY}>Cancel</button>
        <Saved result={error ? { ok: false, text: error } : null} />
      </div>
    </form>
  );
}

type AddProps = { people: LicensePick[]; names: string[]; person?: string; kind?: string; today: string };
function useAdd(open: boolean) {
  const [adding, setAdding] = useState(open);
  const [said, setSaid] = useState<string | null>(null);
  return { adding, said, open: () => { setAdding(true); setSaid(null); }, done: (text?: string) => { setAdding(false); setSaid(text ?? null); } };
}

/** The button at the top of the Licenses page. It opens by itself when a link names the person. */
export function AddLicense(props: AddProps) {
  const add = useAdd(!!props.person);
  return (
    <Card>
      <div id="add" className="scroll-mt-20" />
      <CardHead title="Add a license" sub="Choose the person, the license and the day it runs out" icon={Plus} />
      {add.adding ? <LicenseFields row={null} {...props} done={add.done} /> : (
        <div className="flex flex-wrap items-center gap-3 p-5">
          <button type="button" onClick={add.open} className={PRIMARY}><Plus className="h-4 w-4" /> Add a license</button>
          <Saved result={add.said ? { ok: true, text: add.said } : null} />
        </div>
      )}
    </Card>
  );
}

export function LicenseLine({ row, people, names, canWrite, showWho = true, today }: { row: LicenseRow; people: LicensePick[]; names: string[]; canWrite: boolean; showWho?: boolean; today: string }) {
  const [open, setOpen] = useState(false);
  const what = `${licenseLabel(row.kind)} for ${row.who}`;
  if (open) return <LicenseFields row={row} people={people} names={names} today={today} done={() => setOpen(false)} />;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
      <div className="min-w-0 flex-1 basis-56">
        {showWho && <Link href={`/dashboard/people/${row.employee_id}#licenses`} className="text-sm font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{row.who}</Link>}
        <p className={showWho ? 'mt-0.5 text-sm text-slate-700' : 'text-sm font-semibold text-navy-deep'}>{licenseLabel(row.kind)}</p>
        <p className="mt-0.5 text-xs text-slate-600">{[row.checked_on ? `seen ${dayLabel(row.checked_on)}` : 'not seen by the office yet', row.note].filter(Boolean).join(' · ')}</p>
      </div>
      <Pill tone={row.tone}>{row.says}</Pill>
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setOpen(true)} className={SECONDARY} aria-label={`Edit ${what}`}><Pencil className="h-3.5 w-3.5" /> Edit</button>
          <RemoveButton what={what} ask="This removes the date and its reminders." onRemove={() => removeLicense({ employee_id: row.employee_id, kind: row.kind })} />
        </div>
      )}
    </div>
  );
}

/** Every license on file, soonest to run out first. */
export default function LicenseBoard({ rows, people, names, canWrite, today }: { rows: LicenseRow[]; people: LicensePick[]; names: string[]; canWrite: boolean; today: string }) {
  const [who, setWho] = useState('');
  const [kind, setKind] = useState('');
  const shown = rows.filter((r) => (!who || r.employee_id === who) && (!kind || r.kind === kind));
  const holders = [...new Map(rows.map((r) => [r.employee_id, r.who]))].sort((a, b) => a[1].localeCompare(b[1]));
  const kinds = [...LICENSE_KINDS.map((k) => k.key as string), ...names].filter((k) => rows.some((r) => r.kind === k));
  return (
    <Card>
      <CardHead title="Licenses on file" sub={`${rows.length} recorded, soonest to run out first`} icon={BadgeCheck} />
      {rows.length === 0 ? <div className="p-5"><Empty>No licenses recorded yet.</Empty></div> : (
        <>
          <div className="grid gap-4 border-b border-slate-100 p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="lb-who" className={LABEL}>Person</label>
              <select id="lb-who" value={who} onChange={(e) => setWho(e.target.value)} className={FIELD}>
                <option value="">Everyone</option>
                {holders.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="lb-kind" className={LABEL}>License or certificate</label>
              <select id="lb-kind" value={kind} onChange={(e) => setKind(e.target.value)} className={FIELD}>
                <option value="">All of them</option>
                {kinds.map((k) => <option key={k} value={k}>{licenseLabel(k)}</option>)}
              </select>
            </div>
          </div>
          {shown.length === 0 && <div className="p-5"><Empty>Nothing recorded for that choice.</Empty></div>}
          <ul className="divide-y divide-slate-100">
            {shown.map((r) => <li key={`${r.employee_id}-${r.kind}`}><LicenseLine row={r} people={people} names={names} canWrite={canWrite} today={today} /></li>)}
          </ul>
        </>
      )}
    </Card>
  );
}

/** On one person's page: anything beyond the usual five, and a way to add one. */
export function NamedLicenses({ rows, ...props }: AddProps & { rows: LicenseRow[] }) {
  const add = useAdd(false);
  return (
    <div className="border-t border-slate-100">
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => <li key={r.kind}><LicenseLine row={r} people={props.people} names={props.names} canWrite showWho={false} today={props.today} /></li>)}
      </ul>
      {add.adding ? <LicenseFields row={null} {...props} kind="other" done={add.done} /> : (
        <div className="flex flex-wrap items-center gap-3 px-5 py-3">
          <button type="button" onClick={add.open} className={SECONDARY}><Plus className="h-3.5 w-3.5" /> Add another license or certificate</button>
          <Saved result={add.said ? { ok: true, text: add.said } : null} />
        </div>
      )}
    </div>
  );
}
