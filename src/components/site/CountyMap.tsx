import { NJ_COUNTIES, NJ_VIEWBOX } from '@/lib/nj-counties';

const HOME = 'middlesex';
const order = [...NJ_COUNTIES].sort((a, b) => a.cy - b.cy);
const office = NJ_COUNTIES.find((c) => c.slug === HOME)!;

/** New Jersey filling in from north to south, with the office's county in gold. */
export default function CountyMap({ className = '' }: { className?: string }) {
  return (
    <svg data-m="map" viewBox={NJ_VIEWBOX} role="img" aria-label="Map of New Jersey. The office is in South Plainfield, Middlesex County." className={`mm-map overflow-visible ${className}`}>
      {order.map((c, i) => (
        <path key={c.slug} d={c.d} data-home={c.slug === HOME ? '' : undefined} style={{ '--i': i } as React.CSSProperties} />
      ))}
      <circle className="mm-ping" cx={office.cx} cy={office.cy} r="14" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx={office.cx} cy={office.cy} r="7" fill="#131c4f" />
    </svg>
  );
}
