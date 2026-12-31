import { Fragment } from 'react';

/** A heading whose words rise into place one after another. Reads as normal text. */
export function Rise({ text, className = '', from = 0 }: { text: string; className?: string; from?: number }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="mm-word">
            <span className={className} style={{ '--i': i + from } as React.CSSProperties}>{w}</span>
          </span>
        </Fragment>
      ))}
    </>
  );
}

/** A passage that lights up word by word as it is scrolled through. */
export function LightUp({ text, className = '' }: { text: string; className?: string }) {
  const words = text.split(' ');
  return (
    <p data-scroll="read" className={`mm-light ${className}`} style={{ '--n': words.length } as React.CSSProperties}>
      {words.map((w, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span style={{ '--i': i } as React.CSSProperties}>{w}</span>
        </Fragment>
      ))}
    </p>
  );
}
