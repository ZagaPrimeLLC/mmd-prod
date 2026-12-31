/**
 * Runs before each build. Puts the photo clips in public/video/clips, so
 * visitors get them from this site and nowhere else. It uses the first of:
 *   1. the files in public/video/clips, once the clips are committed there
 *   2. the bundle an earlier build kept in .next/cache
 *   3. the media library the bundle is stored in
 * With none of them the build goes on and those pictures stay stills.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BUNDLE = 'https://d2ol7oe51mr4n9.cloudfront.net/user_38tyTiLTum8k7mDtv7Fn9Kt7ZjI/a99c8973-1506-4570-aad3-0ba7eb785447.tar';
const SHA256 = '9e68c7effbc7970a411ee49217cfc304384039ffd33fc139ecea86757a594fcb';
const TO = new URL('../public/video/clips/', import.meta.url);
const KEPT_IN = new URL('../.next/cache/clips/', import.meta.url);
const KEPT = new URL(`${SHA256.slice(0, 12)}.tar`, KEPT_IN);

const has = (file) => access(file).then(() => true, () => false);
const right = (data) => createHash('sha256').update(data).digest('hex') === SHA256;

try {
  if (await has(new URL('library.mp4', TO))) {
    console.log('clips: already in the site');
  } else {
    await mkdir(TO, { recursive: true });
    await mkdir(KEPT_IN, { recursive: true });
    const kept = (await has(KEPT)) && right(await readFile(KEPT));
    if (!kept) {
      const res = await fetch(BUNDLE, { signal: AbortSignal.timeout(90_000) });
      const data = Buffer.from(await res.arrayBuffer());
      if (!res.ok || !right(data)) throw new Error(`the library answered ${res.status}`);
      await writeFile(KEPT, data);
    }
    execFileSync('tar', ['-xf', fileURLToPath(KEPT), '-C', fileURLToPath(TO)]);
    console.log(`clips: ${(await readdir(TO)).length - 1} from the ${kept ? 'kept copy' : 'library'}`);
  }
} catch (e) {
  console.warn(`clips: missing, their pictures stay still (${e.message})`);
}
