/**
 * Pictures on the public site. They are illustrations, not MMD's own clients or
 * staff, and the footer says so. focus keeps faces in view when a box crops the
 * picture. clip is a silent loop of the same picture: with one, the people in
 * it really move. Without one, the picture drifts slowly.
 */
export type SitePhoto = { src: string; alt: string; focus?: string; drift?: 'in' | 'left' | 'right'; clip?: string };

const p = (name: string, alt: string, focus: string, drift: SitePhoto['drift'] = 'in', clip?: string): SitePhoto => ({
  src: `/images/site/${name}.webp`, alt, focus, drift, clip: clip && `/video/clips/${clip}.mp4`,
});

export const PHOTOS = {
  album: p('album', 'A support worker and a young woman who uses a wheelchair looking through a photo album', '52% 12%', 'left'),
  art: p('art', 'A man painting a bright canvas in an art class with a support worker beside him', '60% 15%', 'left', 'art'),
  boardgame: p('boardgame', 'A support worker and a man laughing over a board game at a dining table', '50% 10%'),
  bus: p('bus', 'A woman checking her bus ticket at a stop with a support worker beside her', '45% 12%', 'right'),
  cafe: p('cafe', 'A woman ordering at a cafe counter with a support worker beside her', '45% 15%', 'left', 'cafe'),
  conversation: p('conversation', 'A woman who uses a power wheelchair talking with a support worker in a bright lounge', '40% 12%'),
  cpr: p('cpr', 'Two support workers practicing CPR on a training dummy', '55% 12%', 'in', 'cpr'),
  garden: p('garden', 'A man watering tomato plants in a garden while a support worker points out the ripe ones', '58% 10%', 'right'),
  grocery: p('grocery', 'A woman choosing apples in a grocery store with a support worker holding the list', '62% 30%', 'left'),
  jigsaw: p('jigsaw', 'A woman and a support worker working on a jigsaw puzzle at a sunny table', '45% 12%', 'right', 'jigsaw'),
  kitchen: p('kitchen', 'A man cracking eggs into a bowl in a kitchen while a support worker watches', '48% 10%', 'in', 'kitchen'),
  library: p('library', 'A man checking out books at a library with a support worker', '45% 12%', 'right'),
  listening: p('listening', 'A woman and a support worker talking over a book and cups of tea', '55% 12%'),
  mentor: p('mentor', 'An experienced support worker going over a notebook with a new colleague', '50% 12%', 'left', 'mentor'),
  music: p('music', 'A man playing guitar while a support worker smiles beside him', '52% 10%', 'left', 'music'),
  office: p('office', 'A support worker with a headset taking notes at an office desk', '45% 12%'),
  park: p('park', 'A man and a support worker sharing a snack on a park bench', '38% 12%', 'right', 'park'),
  plan: p('plan', 'A support worker and a couple going over a written plan at a table', '50% 15%', 'left'),
  routine: p('routine', 'A man who uses a wheelchair choosing a shirt with a support worker', '45% 8%', 'in', 'routine'),
  team: p('team', 'A team of support workers in navy polo shirts smiling together outside an office', '50% 15%', 'in', 'team'),
  teamwork: p('teamwork', 'Two support workers looking over a weekly plan together', '55% 15%', 'right'),
  walk: p('walk', 'A support worker walking beside a woman who uses a walker on a leafy street', '55% 18%', 'left'),
  porch: p('porch', 'An older woman and a support worker laughing over coffee on a front porch', '50% 12%', 'left', 'porch'),
  // The crops these clips were made from. Faces sit near the top, so they are held there.
  albumTall: p('album-tall', 'A support worker and a young woman who uses a wheelchair looking through a photo album', '50% 0%', 'in', 'album'),
  boardgameTall: p('boardgame-tall', 'A support worker and a man laughing over a board game at a dining table', '50% 0%', 'in', 'boardgame'),
  gardenSquare: p('garden-square', 'A man watering tomato plants in a garden while a support worker points out the ripe ones', '50% 0%', 'in', 'garden'),
  libraryTall: p('library-tall', 'A man checking out books at a library with a support worker', '50% 0%', 'in', 'library'),
  walkTall: p('walk-tall', 'A support worker walking beside a woman who uses a walker on a leafy street', '50% 0%', 'in', 'walk'),
  breakfast: { src: '/video/hero-mobile.webp', alt: 'A support worker smiling with a man over breakfast at a sunny kitchen table', focus: '50% 20%', clip: '/video/hero-mobile.mp4' },
  welcome: p('welcome', 'A man opening his front door to a support worker', '50% 12%', 'in', 'welcome'),
} as const satisfies Record<string, SitePhoto>;
