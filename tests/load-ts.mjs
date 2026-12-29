import { existsSync, readFileSync } from 'node:fs';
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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const require = (name) => {
    if (name in stubs) return stubs[name];
    const local = name.startsWith('@/') ? path.resolve(src, name.slice(2)) : name.startsWith('.') ? path.resolve(path.dirname(full), name) : null;
    if (local) return loadTs(existsSync(`${local}.ts`) ? `${local}.ts` : `${local}.tsx`, stubs, seen);
    return nodeRequire(name);
  };
  new Function('exports', 'require', code)(exports, require);
  return exports;
}
