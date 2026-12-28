import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const nodeRequire = createRequire(import.meta.url);

/** Load a TypeScript module from src, and what it imports. `stubs` replace modules by name. */
export function loadTs(file, stubs = {}, seen = new Map()) {
  const full = path.resolve(src, file);
  if (seen.has(full)) return seen.get(full);
  const exports = {};
  seen.set(full, exports);
  const code = ts.transpileModule(readFileSync(full, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const require = (name) => {
    if (name in stubs) return stubs[name];
    if (name.startsWith('@/')) return loadTs(`${name.slice(2)}.ts`, stubs, seen);
    if (name.startsWith('.')) return loadTs(`${path.resolve(path.dirname(full), name)}.ts`, stubs, seen);
    return nodeRequire(name);
  };
  new Function('exports', 'require', code)(exports, require);
  return exports;
}
