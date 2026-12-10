// Architecture rules for the web app that the module boundary check cannot see, because
// scripts/check-boundaries.mjs only walks src/.
//   1. Only web/src/shell/ (the app's entry wiring) may import module code.
//   2. Everything else in web/ sees the modules through the ui's public entry, src/ui/index.ts.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const WEB_SRC = join(ROOT, 'web', 'src');
const SRC = join(ROOT, 'src');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** Relative import specifiers in a file: `import … from`, `export … from`, `import '…'`, `import('…')`. */
function relativeImports(text: string): string[] {
  const re = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  return [...text.matchAll(re)].map((m) => m[1] ?? m[2]!).filter((spec) => spec.startsWith('.'));
}

/** Imports that reach into src/, as paths relative to src/ (e.g. "ui", "auth", "ui/present/words"). */
function moduleImports(file: string): string[] {
  return relativeImports(readFileSync(file, 'utf8'))
    .map((spec) => relative(SRC, resolve(dirname(file), spec)))
    .filter((rel) => !rel.startsWith('..'))
    .map((rel) => rel.split(sep).join('/').replace(/\/index(\.ts)?$/, ''));
}

describe('web/ architecture', () => {
  const files = sourceFiles(WEB_SRC);
  const inShell = (file: string) => relative(WEB_SRC, file).split(sep)[0] === 'shell';

  it('finds the web sources (guards against this test silently checking nothing)', () => {
    expect(files.length).toBeGreaterThan(5);
    expect(files.some(inShell)).toBe(true);
    expect(files.flatMap(moduleImports)).toContain('ui');
  });

  it('outside shell/, the only module import is the ui public entry', () => {
    const violations = files
      .filter((f) => !inShell(f))
      .flatMap((f) => moduleImports(f).filter((m) => m !== 'ui').map((m) => `${relative(ROOT, f)} imports src/${m}`));
    expect(violations).toEqual([]);
  });

  it('shell/ imports modules only through their public entry, never their internals', () => {
    const violations = files
      .filter(inShell)
      .flatMap((f) => moduleImports(f).filter((m) => m.includes('/') && m !== 'analytics/worker-client').map((m) => `${relative(ROOT, f)} imports src/${m}`));
    // analytics/worker-client is the one documented exception: analytics' contract gives it to the
    // app entry (analyzeInWorker), and analytics' index does not re-export it.
    expect(violations).toEqual([]);
  });
});
