import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AUD-02: something makes the tests run, and nothing in the main suite passes by skipping on one machine's files.
const ROOT = join(__dirname, '..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

describe('Feature: the suite runs on push and in CI', () => {
  it('Scenario: the pre-push hook runs the typecheck (and still the api check)', () => {
    const hook = read('.githooks/pre-push');
    expect(hook).toMatch(/^npm run --silent typecheck$/m);
    expect(hook).toMatch(/^npm run --silent api:check$/m);
  });

  it('Scenario: CI runs the typecheck and the full suite on pull requests and on main', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toMatch(/pull_request:/);
    expect(ci).toMatch(/branches: \[main\]/);
    expect(ci).toContain('npm run typecheck');
    expect(ci).toContain('vitest run');
  });

  it('Scenario: no test in test/ skips by environment; one-Mac checks live in test-this-mac/', () => {
    const offenders = readdirSync(join(ROOT, 'test'), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith('.ts') && f !== 'conventions.test.ts')
      .filter((f) => /\.(skipIf|runIf)\(/.test(read(join('test', f))));
    expect(offenders).toEqual([]);
  });

  it('Scenario: no test in test/ names a path on one person’s Mac', () => {
    const offenders = readdirSync(join(ROOT, 'test'), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith('.ts') && f !== 'conventions.test.ts')
      .filter((f) => /\/Users\/(?!placeholder\/|<)/.test(read(join('test', f))));
    expect(offenders).toEqual([]);
  });
});
