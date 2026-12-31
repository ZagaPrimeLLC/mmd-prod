import { onboardingChecks } from '@/lib/site';

/** A tick that draws itself the first time its box is seen. */
export function Tick({ className = 'text-crest-royal' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" className={`mm-tick mt-0.5 h-6 w-6 shrink-0 ${className}`}>
      <path pathLength={1} d="M4 12.5 10 18.5 20.5 6" />
    </svg>
  );
}

/** What every Direct Support Professional clears before working with a client. */
export default function VettingList({ className = '' }: { className?: string }) {
  return (
    <ul data-m="ticks" className={`grid gap-x-10 sm:grid-cols-2 ${className}`}>
      {onboardingChecks.map((c, i) => (
        <li key={c} className="flex gap-3.5 border-t border-crest-ink/15 py-4 text-lg leading-snug" style={{ '--d': i } as React.CSSProperties}>
          <Tick /> {c}
        </li>
      ))}
    </ul>
  );
}
