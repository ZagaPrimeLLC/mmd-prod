/**
 * Runs before each build. Puts the photo clips in public/video/clips, so
 * visitors get them from this site and nowhere else. It uses the first of:
 *   1. the file in public/video/clips, once the clips are committed there
 *   2. the copy an earlier build kept in .next/cache
 *   3. the media library the clips were made in
 * With none of them the build goes on and that picture stays a still.
 */
import { access, copyFile, mkdir, writeFile } from 'node:fs/promises';

const FROM = 'https://d2ol7oe51mr4n9.cloudfront.net/user_38tyTiLTum8k7mDtv7Fn9Kt7ZjI/';
const TO = new URL('../public/video/clips/', import.meta.url);
const KEPT = new URL('../.next/cache/clips/', import.meta.url);
const CLIPS = {
  library: 'a47f583d-713e-44d6-b152-69bd3c0551af',
  porch: '4ab957b1-8b06-4cf3-ae5d-9ab686c5449f',
  walk: '7bf228f9-0ef8-4691-ad2b-dd8847497b4d',
  boardgame: 'afba846e-d888-4dc6-a118-d500be783b07',
  album: '3f4944e6-5301-4d18-951b-323c95ff9c62',
  garden: '00ee5396-1322-4c63-b07a-92bc64886bb7',
  art: 'c407e09f-3338-4f7f-8f24-5c300dfc3fa5',
  team: '6ff4c99f-886a-4d16-87b1-e9d1df82b1a7',
};

const has = (file) => access(file).then(() => true, () => false);

await mkdir(TO, { recursive: true });
await mkdir(KEPT, { recursive: true });
await Promise.all(Object.entries(CLIPS).map(async ([name, id]) => {
  const file = new URL(`${name}.mp4`, TO);
  const kept = new URL(`${id}.mp4`, KEPT);
  if (await has(file)) return;
  try {
    const from = (await has(kept)) ? 'kept copy' : 'library';
    if (from === 'library') {
      const res = await fetch(`${FROM}${id}.mp4`, { signal: AbortSignal.timeout(30_000) });
      const data = Buffer.from(await res.arrayBuffer());
      if (!res.ok || data.toString('latin1', 4, 8) !== 'ftyp') throw new Error(`answered ${res.status}`);
      await writeFile(kept, data);
    }
    await copyFile(kept, file);
    console.log(`clip ${name}: ${from}`);
  } catch (e) {
    console.warn(`clip ${name}: missing, its picture stays still (${e.message})`);
  }
}));
