import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * OPT-IN, never in `npm test` (AUD-02). These read files that live outside this repo, on one Mac: the AppyTron template,
 * the segment-writer skill in the plugins checkout, the voice profile and a past run's log. Run them with
 * `scripts/test-this-mac.sh`. A missing file FAILS here rather than skipping, so an opt-in run cannot pass by finding
 * nothing. Paths are relative to your home and each can be overridden.
 *
 * Moved from test/ct0108-tester.test.ts (CT-0108, Tester).
 *  1. the pre-step file is the template's, byte for byte (known to fail since 2026-11-03: create-console.ts has
 *     drifted from the template — see docs/AGENT-NOTES.md);
 *  2. the segment-writer skill keeps its contract: names, fixture, example draft inside the envelope, every cited id real.
 */

const HOME = homedir();
const TEMPLATE =
  process.env['APPYTRON_TEMPLATE_CREATE_CONSOLE'] ?? join(HOME, 'dev/ad/apps/appytron/template/src/main/create-console.ts');
const SKILL =
  process.env['SEGMENT_WRITER_SKILL_DIR'] ?? join(HOME, 'dev/ad/appydave-plugins/writers-room/skills/segment-writer');
const VOICE = process.env['VOICE_PROFILE'] ?? join(HOME, 'dev/video-projects/v-appydave/voice-profile.md');

describe('Feature: the CT-0043 pre-step is the template seam, adopted as is', () => {
  it('Scenario: given the template, when create-console.ts is compared, then it is byte-identical (diff -q empty)', () => {
    expect(existsSync(TEMPLATE), `template not found at ${TEMPLATE}`).toBe(true);
    expect(readFileSync(join(__dirname, '..', 'src', 'main', 'create-console.ts'), 'utf8')).toBe(
      readFileSync(TEMPLATE, 'utf8'),
    );
  });
});

// ── 2. the skill ───────────────────────────────────────────────────────────────────────────────────────────────────

const haveSkill = existsSync(join(SKILL, 'SKILL.md'));

it('the segment-writer skill is on this machine (set SEGMENT_WRITER_SKILL_DIR if it lives elsewhere)', () => {
  expect(haveSkill, `no SKILL.md in ${SKILL}`).toBe(true);
});
const skill = () => readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
const fixture = () =>
  JSON.parse(readFileSync(join(SKILL, 'references', 'knowledge-fixture.json'), 'utf8'));
const example = () => readFileSync(join(SKILL, 'references', 'example-load.md'), 'utf8');

/** The draft table in example-load.md: `| p1 | text | r_kn0001, r_kn0004 |`. */
function draftRows(): Array<{ id: string; text: string; uses: string[] }> {
  return example()
    .split('\n')
    .map((l) => /^\|\s*(p\d+)\s*\|\s*(.+?)\s*\|\s*(r_kn\d+.*?)\s*\|\s*$/.exec(l))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ id: m[1], text: m[2], uses: m[3].match(/r_kn\d+/g) ?? [] }));
}

/** The `source` of the last real write_transcript in the example's call block (an ellipsis source is skipped). */
function sourceOfLastTranscriptCall(): string {
  const sources = [...example().matchAll(/"source":"([^"]*)"/g)]
    .map((m) => m[1])
    .filter((s) => s !== '…');
  return sources[sources.length - 1] ?? '';
}

describe.runIf(haveSkill)('Feature: the segment-writer skill keeps its contract', () => {
  it('Scenario: given SKILL.md, when read, then it names the authoring order, the trigger minimum, dry runs and the voice profile', () => {
    const s = skill();
    for (const must of [
      'script.create',
      'create_script',
      'write_transcript',
      'write_trigger_set',
      'dryRun: true',
      'voice-profile',
      'At least 2 triggers',
    ]) {
      expect(s, must).toContain(must);
    }
    expect(s).toMatch(/Never invent facts/i);
    expect(existsSync(VOICE)).toBe(true);
    expect(s).toContain(VOICE);
  });

  it('Scenario: given SKILL.md section 2, when read, then it still asks for a paragraph-to-resource-ids trace passed as the transcript source (the rule the example is checked against)', () => {
    const flat = skill().replace(/\s+/g, ' ');
    expect(flat).toContain('trace list (paragraph \u2192 resource ids)');
    expect(flat).toContain('pass it as the transcript `source`');
  });

  it('Scenario: given the fixture, when parsed, then it has 3+ knowledge items of the allowed kinds, unique ids, each with meta.why', () => {
    const d = fixture();
    expect(d.schema).toBe(1);
    const ids = d.resources.map((r: { id: string }) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(d.resources.length).toBeGreaterThanOrEqual(3);
    for (const r of d.resources) {
      expect(['dossier', 'capture', 'link', 'note'], r.id).toContain(r.kind);
      expect(typeof r.meta?.why === 'string' && r.meta.why.length > 10, r.id).toBe(true);
    }
  });

  it('Scenario: given the example draft, when measured, then it is one segment inside the envelope (40-120 words, 2-4 paragraphs of 250 chars or fewer, no em-dash, no anti-voice words)', () => {
    const rows = draftRows();
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.length).toBeLessThanOrEqual(4);
    const words = rows.reduce((n, r) => n + r.text.split(/\s+/).length, 0);
    expect(words).toBeGreaterThanOrEqual(40);
    expect(words).toBeLessThanOrEqual(120);
    for (const r of rows) {
      expect(r.text.length, r.id).toBeLessThanOrEqual(250);
      expect(r.text, r.id).not.toContain('—');
      expect(r.text.toLowerCase(), r.id).not.toMatch(
        /game.changing|revolutionary|ultimate|supercharge|unleash|unlock|seamless|10x|mind blowing|fast paced/,
      );
    }
  });

  it('Scenario: given the example trace list, when each cited id is looked up, then it exists in the fixture and every paragraph cites one', () => {
    const known = new Set(fixture().resources.map((r: { id: string }) => r.id));
    for (const r of draftRows()) {
      expect(r.uses.length, r.id).toBeGreaterThan(0);
      for (const id of r.uses) expect(known.has(id), `${r.id} cites ${id}`).toBe(true);
    }
  });

  it('Scenario: given the example transcript source, when its ids are looked up, then each is a fixture id', () => {
    const known = new Set(fixture().resources.map((r: { id: string }) => r.id));
    const source = sourceOfLastTranscriptCall();
    const ids = source.match(/r_kn\d+/g) ?? [];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(known.has(id), id).toBe(true);
  });

  // Round-2 finding, fixed in round 3: the example's source now carries the paragraph -> ids trace
  // ("p1: r_kn0001; p2: r_kn0001, r_kn0004; p3: r_kn0003"), as SKILL.md section 2 asks, from the first write of the
  // re-run under APPYTRON_HOME=/tmp/teletubby-isolated.Xaosvf.
  it('Scenario: given SKILL.md asks for a paragraph-to-ids trace in source, when the example source is read, then it maps each paragraph id to its resources', () => {
    const source = sourceOfLastTranscriptCall();
    for (const row of draftRows()) {
      const at = source.indexOf(row.id);
      expect(at, `source mentions ${row.id}`).toBeGreaterThanOrEqual(0);
      const tail = source.slice(at, at + 80);
      for (const id of row.uses) expect(tail, `${row.id} -> ${id}`).toContain(id);
    }
  });

  // Round-2 finding, fixed in round 3. Judged by the Tester in round 3: pinning a test to one /tmp run folder is fragile
  // (gone after a reboot or tmp clean), so the order is asserted two ways. (a) HERMETIC: the example's own log table and
  // its call block must list the same calls in the same order, and that order must be the authoring order with each
  // write's dry run immediately before its real call. (b) AGAINST THE LOG, when the run folder still exists: the folder
  // is read from the example's own header, so a re-run needs no edit here; the check skips when the log is gone.
  const VERBS = [
    'create_set',
    'create_script',
    'write_transcript',
    'write_trigger_set',
    'get_script',
  ];
  const callRe = new RegExp(`call (${VERBS.join('|')}) `);
  const listedCalls = () =>
    example()
      .split('\n')
      .map((l) => {
        const m = callRe.exec(l);
        return m ? `${m[1]}:${l.includes('"dryRun":true')}` : null;
      })
      .filter((c): c is string => c !== null);
  const tableCalls = () =>
    example()
      .split('\n')
      .map((l) => /^\|\s*([1-9]\d*)\s*\|\s*`(\w+)`\s*\|\s*(true)?\s*\|/.exec(l))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => `${m[2]}:${m[3] === 'true'}`);

  it('Scenario: given the example, when its log table and its call block are read, then they list the same calls in the same order, in authoring order with each dry run just before its real call', () => {
    expect(listedCalls()).toEqual(tableCalls());
    expect(listedCalls()).toEqual([
      'create_set:false',
      'create_script:true',
      'create_script:false',
      'write_transcript:true',
      'write_transcript:false',
      'write_trigger_set:true',
      'write_trigger_set:false',
      'get_script:false',
    ]);
  });

  // The run folder is a /tmp folder named in the example, so this one check still skips once that folder is gone
  // (a reboot clears it). The hermetic order check above stands in for it.
  const runHome = /APPYTRON_HOME=(\/tmp\/teletubby-isolated\.\w+)/.exec(
    haveSkill ? example() : '',
  )?.[1];
  it.skipIf(!runHome || !existsSync(`${runHome}/app.log`))(
    'Scenario: given the app log of the run the example describes, when it is read, then the order the verbs ran is the order listed (a failed startup context_select aside)',
    () => {
      const ran = readFileSync(`${runHome}/app.log`, 'utf8')
        .split('\n')
        .map((l) => {
          try {
            return JSON.parse(l);
          } catch {
            return null;
          }
        })
        .filter(
          (j) =>
            j &&
            j.msg === 'capability' &&
            j.principal === 'agent' &&
            j.ok === true &&
            VERBS.includes(j.capability),
        )
        .map((j) => `${j.capability}:${j.dryRun === true}`);
      expect(listedCalls()).toEqual(ran);
    },
  );

  // Round-1 finding, fixed in round 2: the call block now lists each dry run AND the real write that followed it,
  // in the order they ran (last re-run 2026-10-08 under APPYTRON_HOME=/tmp/teletubby-isolated.Xaosvf).
  it('Scenario: given the example call block, when its calls are read, then each of create_script, write_transcript and write_trigger_set also appears without dryRun', () => {
    const lines = example().split('\n');
    for (const verb of ['create_script', 'write_transcript', 'write_trigger_set']) {
      const calls = lines.filter((l) => l.includes(`call ${verb} `));
      expect(
        calls.some((l) => !l.includes('"dryRun":true')),
        verb,
      ).toBe(true);
    }
  });

  // Round-1 finding, fixed in round 2: p1 no longer claims a wish or a duration; it states only the dossier's gap
  // (nothing turns research into a segment). The loaded transcript was re-written to match.
  it('Scenario: given the example draft, when its sentences are checked against the knowledge, then it makes no claim about how long David has wanted this', () => {
    const draft = draftRows()
      .map((r) => r.text)
      .join(' ')
      .toLowerCase();
    expect(draft).not.toContain('for a while');
  });
});
