/** Numbered steps beside a line that draws itself as they are read. */
export default function Steps({ steps, on = 'light' }: { steps: { title: string; body: string }[]; on?: 'light' | 'dark' }) {
  const dark = on === 'dark';
  return (
    <ol data-scroll="line" className="relative">
      <span aria-hidden className={`absolute bottom-10 left-[1.45rem] top-6 w-1 rounded ${dark ? 'bg-white/20' : 'bg-crest-haze'}`} />
      <span aria-hidden className="mm-draw absolute bottom-10 left-[1.45rem] top-6 w-1 rounded bg-crest-sun" />
      {steps.map((s, i) => (
        <li key={s.title} data-m="rise" className="relative flex gap-5 pb-10 last:pb-0 sm:gap-7">
          <span aria-hidden className="grid h-[3.1rem] w-[3.1rem] shrink-0 place-items-center rounded-full bg-crest-sun font-display text-xl font-extrabold text-crest-ink">{i + 1}</span>
          <div className="pt-1.5">
            <h3 className="text-2xl font-bold sm:text-[1.75rem]">{s.title}</h3>
            <p className={`mt-2 max-w-[48ch] text-lg leading-relaxed ${dark ? 'text-white/85' : 'text-crest-ink/85'}`}>{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
