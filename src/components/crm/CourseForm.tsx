'use client';

import { useState, useTransition } from 'react';
import { Loader2 } from 'lucide-react';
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
  const takes = takesCourses({ ...person, state_courses: answer === '' ? null : answer === 'yes' });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setResult(null);
        start(async () => {
          const r = await saveCourses(person.id, fd);
          setResult(r.ok ? { ok: true, text: 'Saved' } : { ok: false, text: r.error });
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
      {takes && COURSE_GROUPS.map((g) => (
        <fieldset key={String(g.days)} className="border-t border-slate-100 pt-4">
          <legend className="sr-only">{g.title}</legend>
          <p className="text-sm font-bold text-navy-deep" aria-hidden>{g.title}</p>
          <p className="mt-0.5 text-xs text-slate-500">{g.note}</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {COURSES.filter((c) => c.days === g.days).map((c) => {
              const v = courseView(person, c.key, rows, today);
              return (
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
              );
            })}
          </ul>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={PRIMARY}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Save courses
        </button>
        <Saved result={result} />
      </div>
    </form>
  );
}
