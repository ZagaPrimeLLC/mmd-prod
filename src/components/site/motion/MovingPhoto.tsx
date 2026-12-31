import Clip from './Clip';

export type Drift = 'in' | 'out' | 'left' | 'right';

/**
 * Gives a photograph its movement: it opens downward as it scrolls in, drifts
 * slowly while on screen and slides a little against the scroll. A photo with a
 * clip plays the clip over the still instead of drifting. Fills its
 * (positioned, clipped) parent; the picture itself goes in as children.
 */
export default function MovingPhoto({
  children, clip, drift = 'in', hero = false, position,
}: {
  children: React.ReactNode;
  clip?: string;
  /** null for a film, which moves by itself. */
  drift?: Drift | null;
  /** The opening of a page: no entrance, and it lags behind as the page scrolls away. */
  hero?: boolean;
  /** CSS object-position of the clip, the same as the still under it. */
  position?: string;
}) {
  return (
    <div className="mmd-photo" data-photo={hero ? 'hero' : ''}>
      <div className="mmd-photo-slide">
        <div className="mmd-photo-fill" data-drift={clip || !drift ? undefined : drift}>
          {children}
          {clip && <Clip src={clip} position={position} />}
        </div>
      </div>
    </div>
  );
}
