import Photo from '@/components/site/motion/Photo';
import { PHOTOS, type SitePhoto } from '@/lib/photos';

/** A photo, its caption, and how wide it is for its height. */
type Tile = [SitePhoto, string, number];
const ROWS: Tile[][] = [
  [[PHOTOS.gardenSquare, 'Growing tomatoes', 1], [PHOTOS.kitchen, 'Making lunch', 4 / 3], [PHOTOS.libraryTall, 'Library cards', 0.8], [PHOTOS.music, 'Guitar practice', 4 / 3], [PHOTOS.art, 'Art class', 4 / 3]],
  [[PHOTOS.porch, 'Coffee on the porch', 1.5], [PHOTOS.cafe, 'Lunch in town', 4 / 3], [PHOTOS.park, 'A snack in the park', 4 / 3], [PHOTOS.jigsaw, 'Puzzle afternoon', 4 / 3]],
];

function Row({ tiles, back }: { tiles: Tile[]; back?: boolean }) {
  const set = (again: boolean) => (
    <div className={`mm-reel-set ${again ? 'mm-again' : ''}`} aria-hidden={again || undefined}>
      {tiles.map(([photo, label, wide]) => (
        <figure key={label} style={{ '--w': wide } as React.CSSProperties}>
          <Photo photo={again ? { ...photo, alt: '' } : photo} wipe={false} small sizes="(min-width: 1024px) 27vw, 60vw" className="mm-reel-photo" />
          <figcaption className="mt-2.5 text-lg font-semibold">{label}</figcaption>
        </figure>
      ))}
    </div>
  );
  return (
    <div data-live="" data-scroll="" data-back={back ? '' : undefined} className="mm-reel" role="group" aria-label="Photos of days out" tabIndex={0}>
      <div className="mm-reel-shift">
        <div className="mm-reel-track">{set(false)}{set(true)}</div>
      </div>
    </div>
  );
}

/** Two rows of ordinary days, gliding past each other. */
export default function PhotoReel() {
  return (
    <div className="space-y-6">
      <Row tiles={ROWS[0]} />
      <Row tiles={ROWS[1]} back />
    </div>
  );
}
