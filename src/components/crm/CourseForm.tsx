'use client';

import { useState, useTransition } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { saveCourses } from '@/app/(dashboard)/dashboard/people/actions';
import {
  COURSES, COURSE_GROUPS, COURSE_TONE, courseSays, courseView, isDirectSupport, takesCourses, type CoursePerson, type CourseRow,
} from '@/lib/crm/courses';
import { Pill } from '@/components/crm/ui';
import { FIELD, LABEL, PRIMARY, Saved } from '@/components/crm/form';

export default function CourseForm({ person, rows, today }: { person: CoursePerson; rows: CourseRow[]; today: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [answer, setAnswer] = useState(person.state_courses === true ? 'yes' : person.state_courses === false ? 'no' : '');
  // A group opens by itself when something in it is late or close, until someone opens or closes it.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const takes = takesCourses({ ...person, state_courses: answer === '' ? null : answer === 'yes' });

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setResult(null);
        start(async () => {
          const r = await saveCourses(person.id, fd);
          setResult(r.ok ? { ok: true, text: ['Saved.', r.message].filter(Boolean).join(' ') } : { ok: false, text: r.error });
        });
      }}
      className="space-y-5 p-5"
    >
      <div className="sm:w-1/2">
        <label htmlFor="sc-takes" className={LABEL}>Do they need the state’s courses?</label>
        <select id="sc-takes" name="state_courses" value={answer} onChange={(e) => setAnswer(e.target.value)} className={FIELD}>
          <option value="">Go by job title ({isDirectSupport(person.job_title) ? 'yes' : 'no'})</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      </div>
      {takes && (
        <div className="divide-y divide-slate-100 border-y border-slate-100">
          {COURSE_GROUPS.map((g) => {
            const views = COURSES.filter((c) => c.days === g.days).map((c) => ({ c, v: courseView(person, c.key, rows, today) }));
            const late = views.filter(({ v }) => v.state === 'late').length;
            const soon = views.filter(({ v }) => v.state === 'soon').length;
            return (
              <details key={String(g.days)} open={opened[String(g.days)] ?? late + soon > 0} onToggle={(e) => { const open = e.currentTarget.open; setOpened((o) => ({ ...o, [String(g.days)]: open })); }} className="group py-1">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-lg py-3 [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition group-open:rotate-90" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm font-bold text-navy-deep">{g.title}</span>
                  {late > 0 && <Pill tone={COURSE_TONE.late}>{late} late</Pill>}
                  {soon > 0 && <Pill tone={COURSE_TONE.soon}>{soon} due soon</Pill>}
                  <span className="text-xs text-slate-600">{views.filter(({ v }) => v.completed_on).length} of {views.length} finished</span>
                </summary>
                <p className="pl-7 text-xs text-slate-500">{g.note}</p>
                <ul className="mt-1 divide-y divide-slate-100 pl-7">
                  {views.map(({ c, v }) => (
                    <li key={c.key} className="grid gap-2 py-3 sm:grid-cols-[1fr_11rem] sm:items-center">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800">{c.label}{c.yearly && <span className="font-normal text-slate-500">, every year</span>}</p>
                        <div className="mt-1"><Pill tone={COURSE_TONE[v.state]}>{courseSays(v)}</Pill></div>
                      </div>
                      <div>
                        <label htmlFor={`c-${c.key}`} className={LABEL}>Finished on<span className="sr-only">, {c.label}</span></label>
                        <input key={v.completed_on ?? ''} id={`c-${c.key}`} name={`c_${c.key}`} type="date" max={today} defaultValue={v.completed_on ?? ''} className={FIELD} />
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Save courses
        </button>
        <Saved result={result} />
      </div>
    </form>
  );
}
