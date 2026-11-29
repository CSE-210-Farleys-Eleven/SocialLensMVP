/**
 * Structural tests (spec §10.2, task T7): architecture rules as failing tests instead of review
 * comments. Each list below must shrink over time; an entry that is no longer needed fails as stale.
 *
 *   1. Supplier types appear only in src/ui/sources/ (spec §5.1).
 *   2. Page presenters never import each other (spec §5.2 rule 1).
 *   3. Every scenario the spec tags [T], [P] or [S] has a test at that layer, or is listed as pending
 *      with the task that will cover it. ([C], [I], [E] are checked in web/ once it exists, T8.)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const UI = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(UI, '..');
const SPEC = resolve(UI, '../../transition/ui/SPEC.md');

// ---------------------------------------------------------------------------
// The lists. Edit these as work lands; the tests keep them honest.
// ---------------------------------------------------------------------------

/** Old-contract files that still import other modules' types. All are deleted in T17. */
const LEGACY_SUPPLIER_IMPORTS = new Set([
  'contract.ts',
  'present/activity.test.ts',
  'present/identity.test.ts',
  'present/identity.ts',
  'present/metric.ts',
  'samples/index.ts',
  'temporary/accounts-pr21.ts',
  'temporary/analytics-pr20.ts',
  'temporary/extended-activity.ts',
  'temporary/privacy-observations.ts',
]);

/** "US-n.m:LAYER" → the task that will add the test. */
const PENDING_LAYER_TESTS: Record<string, string> = {
  'US-2.3:T': 'T23 auth wrapper (local input type, before auth merges)',
  'US-2.3:P': 'T10a words for the Start screen',
  'US-7.1:P': 'T14a Activity presenter',
  'US-7.2:P': 'T14a Activity presenter',
  'US-8.1:T': 'T24 analytics wrapper (local input type, before analytics merges)',
  'US-8.1:P': 'T15 Engagement presenter',
  'US-8.2:P': 'T15 Engagement presenter',
  'US-9.1:P': 'T16 Accounts presenter',
  'US-6.5:P': 'Later (cut 2026-11-28): needs a privacy-module owner (G-4)',
  'US-13.4:P': 'Later (cut 2026-11-28): combined scope',
};

const LAYER_DIRS = { T: 'sources', P: 'present', S: 'state' } as const;
type Layer = keyof typeof LAYER_DIRS;
const PAGES = ['overview', 'privacy', 'activity', 'engagement', 'accounts'];

// ---------------------------------------------------------------------------

function files(dir: string, test: (name: string) => boolean): string[] {
  const out: string[] = [];
  (function walk(d: string) {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (test(name)) out.push(p);
    }
  })(dir);
  return out;
}

/** Relative import specifiers in a file, including side-effect imports. */
function imports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:from|import)\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]!);
}

const uiRel = (abs: string) => relative(UI, abs).split(sep).join('/');

/** Files outside sources/ that import from another src/ module. */
export function supplierImporters(): string[] {
  return files(UI, (n) => n.endsWith('.ts'))
    .filter((f) => !uiRel(f).startsWith('sources/'))
    .filter((f) => imports(f).some((spec) => relative(SRC, resolve(dirname(f), spec)).split(sep)[0] !== 'ui'))
    .map(uiRel)
    .sort();
}

/** Spec scenarios with their tags, e.g. { 'US-6.2': ['T', 'P', 'C'] }. Later stories have no tags. */
export function specTags(spec = readFileSync(SPEC, 'utf8')): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const m of spec.matchAll(/^- \*\*(US-\d+\.\d+)[^*]*\*\*.*?`((?:\[[A-Z]\])+)`/gm)) {
    out[m[1]!] = [...m[2]!.matchAll(/\[([A-Z])\]/g)].map((t) => t[1]!);
  }
  return out;
}

/** Scenario ids named in test titles under one layer's folder. */
function testedIds(layer: Layer): Set<string> {
  const ids = new Set<string>();
  for (const f of files(join(UI, LAYER_DIRS[layer]), (n) => n.endsWith('.test.ts'))) {
    for (const t of readFileSync(f, 'utf8').matchAll(/\bit\(\s*(['"`])(.*?)\1/g)) {
      for (const id of t[2]!.matchAll(/US-\d+\.\d+/g)) ids.add(id[0]);
    }
  }
  return ids;
}

// ---------------------------------------------------------------------------

describe('structure: supplier types stay in sources/ (spec §5.1)', () => {
  it('no file outside src/ui/sources/ imports another module, apart from the listed legacy files', () => {
    const offenders = supplierImporters().filter((f) => !LEGACY_SUPPLIER_IMPORTS.has(f));
    expect(offenders, 'move the import into a translator in src/ui/sources/').toEqual([]);
  });

  it('every legacy entry is still needed (remove entries as T17 deletes the old contract)', () => {
    const still = new Set(supplierImporters());
    expect([...LEGACY_SUPPLIER_IMPORTS].filter((f) => !still.has(f)), 'stale legacy entries').toEqual([]);
  });
});

describe('structure: pages never import each other (spec §5.2 rule 1)', () => {
  it('no page presenter imports another page presenter', () => {
    const crossings: string[] = [];
    for (const page of PAGES) {
      const file = join(UI, 'present', `${page}.ts`);
      try {
        statSync(file);
      } catch {
        continue; // page not written yet
      }
      for (const spec of imports(file)) {
        const target = uiRel(resolve(dirname(file), spec)).replace(/\.ts$/, '');
        if (PAGES.some((p) => p !== page && target === `present/${p}`)) crossings.push(`${page} -> ${target}`);
      }
    }
    expect(crossings).toEqual([]);
  });
});

describe('structure: every tagged scenario is tested at its layer (spec §10)', () => {
  const tags = specTags();
  const tested = { T: testedIds('T'), P: testedIds('P'), S: testedIds('S') };
  const required = Object.entries(tags).flatMap(([id, ts]) =>
    ts.filter((t): t is Layer => t in LAYER_DIRS).map((layer) => ({ id, layer, key: `${id}:${layer}` })),
  );

  it('reads the spec (sanity: the parser finds the tagged scenarios)', () => {
    expect(Object.keys(tags).length).toBeGreaterThan(40);
    expect(tags['US-6.2']).toEqual(['T', 'P', 'C']);
  });

  it('every [T], [P] and [S] scenario has a test at that layer, or a pending entry naming its task', () => {
    const missing = required.filter((r) => !tested[r.layer].has(r.id) && !(r.key in PENDING_LAYER_TESTS)).map((r) => r.key);
    expect(missing, `add a test titled "${'US-n.m …'}" in src/ui/<layer>/, or a pending entry`).toEqual([]);
  });

  it('no pending entry is stale: once a test exists, the entry must go', () => {
    const stale = Object.keys(PENDING_LAYER_TESTS).filter((key) => {
      const [id, layer] = key.split(':') as [string, Layer];
      return tested[layer].has(id);
    });
    expect(stale).toEqual([]);
  });

  it('every pending entry is a real tagged scenario', () => {
    const known = new Set(required.map((r) => r.key));
    expect(Object.keys(PENDING_LAYER_TESTS).filter((k) => !known.has(k))).toEqual([]);
  });
});
