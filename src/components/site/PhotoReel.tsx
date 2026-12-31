import Photo from '@/components/site/motion/Photo';
import { PHOTOS, type SitePhoto } from '@/lib/photos';

type Tile = [SitePhoto, string];
const ROWS: Tile[][] = [
  [[PHOTOS.garden, 'Growing tomatoes'], [PHOTOS.library, 'Library cards'], [PHOTOS.art, 'Art class'], [PHOTOS.bus, 'Catching the bus'], [PHOTOS.kitchen, 'Making lunch']],
  [[PHOTOS.walk, 'A walk down the block'], [PHOTOS.music, 'Guitar practice'], [PHOTOS.cafe, 'Coffee in town'], [PHOTOS.park, 'Lunch in the park'], [PHOTOS.album, 'Family photos']],
];

function Row({ tiles, back }: { tiles: Tile[]; back?: boolean }) {
  const set = (again: boolean) => (
    <div className={`mm-reel-set ${again ? 'mm-again' : ''}`} aria-hidden={again || undefined}>
      {tiles.map(([photo, label]) => (
        <figure key={label}>
          <Photo photo={again ? { ...photo, alt: '' } : photo} wipe={false} sizes="(min-width: 1024px) 27vw, 60vw" className="aspect-[4/3]" />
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
