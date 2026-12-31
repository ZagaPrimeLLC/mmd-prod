import Image from 'next/image';
import LoopVideo from './LoopVideo';
import type { SitePhoto } from '@/lib/photos';

/**
 * Every photograph on the public site. The crest's stripes wipe it in, it
 * drifts slowly while it is on screen, and it slides a little against the
 * scroll. If the photo has a clip in lib/photos.ts, the clip plays instead of
 * the drift. The box takes its shape from className.
 */
export default function Photo({
  photo, className = '', shape = 'card', sizes = '100vw', priority = false, wipe = true, small = false, children,
}: {
  photo: SitePhoto;
  className?: string;
  shape?: 'card' | 'shield' | 'pennant' | 'plain';
  sizes?: string;
  priority?: boolean;
  wipe?: boolean;
  /** a small box: plays the lighter copy of the clip */
  small?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div data-m={wipe ? 'wipe' : undefined} data-live="" data-scroll="" data-shape={shape} data-clip={photo.clip ? '' : undefined} className={`mm-photo ${className}`}
      style={{ '--focus': photo.focus ?? '50% 20%' } as React.CSSProperties}>
      <div className="mm-photo-slide">
        <div className={photo.clip ? 'mm-photo-fill' : `mm-photo-fill mm-drift-${photo.drift ?? 'in'}`}>
          <Image src={photo.src} alt={photo.alt} fill sizes={sizes} priority={priority} className="object-cover" style={{ objectPosition: photo.focus ?? '50% 20%' }} />
          {photo.clip && <LoopVideo src={small ? photo.clip.replace('/clips/', '/clips/small/') : photo.clip} position={photo.focus ?? '50% 20%'} className="absolute inset-0 h-full w-full object-cover" />}
        </div>
      </div>
      {wipe && (
        <span aria-hidden className="mm-stripes">
          <i /><i /><i /><i /><i /><i /><i />
        </span>
      )}
      {children}
    </div>
  );
}
