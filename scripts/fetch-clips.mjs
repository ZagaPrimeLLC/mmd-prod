/**
 * Runs before each build. Copies the photo clips into public/video/clips, so
 * visitors get them from this site and nowhere else. A clip that is already
 * there is left alone, so once the files are committed this does nothing. If a
 * download fails, the build goes on and that picture stays a still.
 */
import { access, mkdir, writeFile } from 'node:fs/promises';

const FROM = 'https://d2ol7oe51mr4n9.cloudfront.net/user_38tyTiLTum8k7mDtv7Fn9Kt7ZjI/';
const TO = new URL('../public/video/clips/', import.meta.url);
const CLIPS = {
  library: '2eec99ae-b223-42a8-bd08-b2344d630e61',
  porch: '4f072d68-ddf4-49bb-a916-289b8e7749a7',
  walk: '7bf228f9-0ef8-4691-ad2b-dd8847497b4d',
  boardgame: '882a462b-1e77-40d9-aabe-e3ad75e2af2a',
  album: '4745e16f-a17a-436a-9aea-a4f78e00fda3',
  garden: '00ee5396-1322-4c63-b07a-92bc64886bb7',
  art: '30cf658c-50df-4350-a10a-541bbc52af43',
  team: '68ec44d8-b9d1-4daa-9714-b6d203f09c5a',
};

await mkdir(TO, { recursive: true });
await Promise.all(Object.entries(CLIPS).map(async ([name, id]) => {
  const file = new URL(`${name}.mp4`, TO);
  if (await access(file).then(() => true, () => false)) return;
  try {
    const res = await fetch(`${FROM}${id}.mp4`, { signal: AbortSignal.timeout(30_000) });
    const data = Buffer.from(await res.arrayBuffer());
    if (!res.ok || data.toString('latin1', 4, 8) !== 'ftyp') throw new Error(`answered ${res.status}`);
    await writeFile(file, data);
    console.log(`clip ${name}: ${Math.round(data.length / 1024)} KB`);
  } catch (e) {
    console.warn(`clip ${name}: not copied, its picture stays still (${e.message})`);
  }
}));
