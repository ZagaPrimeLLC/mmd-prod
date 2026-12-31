/**
 * Brings its content in the first time it scrolls into view. SiteMotion and
 * motion.css do the work, so reduced-motion users and anyone without
 * JavaScript simply see the finished page.
 */
export default function Reveal({
  children, delay = 0, as: Tag = 'div', className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  as?: 'div' | 'section' | 'li' | 'article';
  className?: string;
}) {
  return (
    <Tag data-enter="" className={className} style={delay ? ({ '--mmd-delay': `${delay}ms` } as React.CSSProperties) : undefined}>
      {children}
    </Tag>
  );
}
