/**
 * INPUT SHAPES — one schema per verb, THE schema: the object the gate parses
 * with is the object describe_capabilities publishes. Field names, types,
 * required/optional and notes are derived from it live (describeInput), so
 * the published surface cannot drift from the validator — the drift a
 * hand-transcribed table in SKILL.md had already begun (2026-09-02).
 */

import { z } from '@appydave/core';
import {
  PROJECT_NAME_MAX,
  PROJECT_NAME_PATTERN,
  TRANSCRIPT_KINDS,
  TRIGGER_STYLES,
} from '@shared/domain';
import { CAMERA_SIDES, RECORDING_SET, TEXT_PRESETS } from '@shared/rig';

/** Fields every command accepts, stripped before the handler sees the rest. */
const commandEnvelope = {
  dryRun: z.boolean().optional(),
  confirmationId: z.string().optional(),
  idempotencyKey: z.string().optional(),
};

const slug = z.string().min(1);

/** A FliHub folder name, verbatim — FliHub's own kebab rule, mirrored not reinvented. */
const projectName = z
  .string()
  .trim()
  .regex(PROJECT_NAME_PATTERN, 'not a FliHub folder name (kebab-case, e.g. d01-kybernesis-12-videos)')
  .max(PROJECT_NAME_MAX, `a FliHub folder name is at most ${PROJECT_NAME_MAX} characters`);

const paragraphInput = z.object({
  id: z.string().optional(),
  text: z.string().min(1),
});

const minorInput = z.object({
  id: z.string().optional(),
  heading: z.string().min(1),
  paragraphs: z.array(paragraphInput).min(1),
});

const majorInput = z.object({
  id: z.string().optional(),
  heading: z.string().min(1),
  minors: z.array(minorInput).min(1),
});

/**
 * A layout as a caller supplies it. `visible` is canonicalised on the way in
 * rather than rejected out of order — the order a human toggled zones in is not
 * information, and refusing it would make a hand-written rig fiddly for no gain.
 */
const layoutInput = z.object({
  visible: z.array(z.enum(RECORDING_SET)).min(1),
  driven: z.enum(RECORDING_SET),
  weights: z.object({
    major: z.number().finite(),
    minor: z.number().finite(),
    triggers: z.number().finite(),
    paragraph: z.number().finite(),
  }),
  camera: z.enum(CAMERA_SIDES),
  text: z.enum(TEXT_PRESETS),
  mirror: z.boolean(),
  focus: z.boolean(),
});

const triggerInput = z.object({
  id: z.string().optional(),
  text: z.string().min(1),
  paragraphId: slug,
});

/** Every verb that takes input. A verb absent here takes {} — published as []. */
export const INPUT = {
  set_active_context: z.object({
        setId: slug.nullish(),
        scriptId: slug.nullish(),
        transcriptId: slug.nullish(),
        style: z.enum(TRIGGER_STYLES).nullish(),
        step: z.number().int().nonnegative().nullish(),
      }),

  context_select: z.object({
        brand: z.string().min(1).optional(),
        project: z.string().min(1).optional(),
        dryRun: z.boolean().optional(),
      }),

  list_sets: z.object({
        allSets: z
          .boolean()
          .optional()
          .describe('show every set, ignoring the open project context'),
      }),

  get_set: z.object({ setId: slug.optional(), full: z.boolean().optional() }),

  get_script: z.object({ setId: slug.optional(), scriptId: slug.optional() }),

  get_transcript: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        transcriptId: slug.optional(),
      }),

  get_trigger_set: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        transcriptId: slug.optional(),
        style: z.enum(TRIGGER_STYLES),
      }),

  get_talent: z.object({ talentId: slug }),

  score_transcript: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        transcriptId: slug.optional(),
        /** Score arbitrary text instead of a stored transcript. */
        text: z.string().min(1).optional(),
        talentId: slug,
        /** Content terms the provenance owner requires to survive re-cadencing. */
        mustTerms: z.array(z.string().min(1)).optional(),
      }),

  create_set: z.object({
        id: slug,
        title: z.string().min(1),
        description: z.string().default(''),
        /**
         * The FliHub folder name, VERBATIM and FULL — `d01-kybernesis-12-videos`,
         * never a short code. On FliHub's side `d01` resolves by prefix to the
         * first alphabetical match: a lookup convenience, not an identifier.
         * Existence over there is NOT checked here — FliHub may be down, and its
         * projects root holds non-project folders too. A caller wanting the
         * courtesy check resolves via FliHub's API (GET :5101/api/query/projects)
         * before calling. David names projects; the app never invents one.
         */
        project: projectName
          .nullish()
          .describe(
            'the FliHub project folder name, VERBATIM and FULL (d01-kybernesis-12-videos) — never a short code; codes are not unique and prefix-resolution picks alphabetically on the FliHub side',
          ),
        ...commandEnvelope,
      }),

  rename_set: z.object({
        setId: slug.optional(),
        title: z.string().trim().min(1).optional(),
        project: projectName
          .nullish()
          .describe(
            'ATTACH only — null→value backfills an unattached set (full folder name, verbatim); changing an attached project is refused: that is a move, not a rename, and moves are not built',
          ),
        ...commandEnvelope,
      }),

  create_script: z.object({
        setId: slug.optional(),
        id: slug,
        n: z.number().int().positive().optional(),
        title: z.string().min(1),
        takeaway: z.string().min(1),
        summary: z.string().min(1),
        /** Optional provenance transcript, so one call can land a whole script. */
        provenance: z
          .object({
            id: slug.optional(),
            corpus: slug,
            source: z.string().min(1),
            topics: z.array(majorInput).min(1),
          })
          .optional(),
        ...commandEnvelope,
      }),

  /**
   * Scripts on demand (B585, ADR-004): plain text in, one named script in the
   * OPEN project's own fli.tubby.json out. How an AI conversation hands over an
   * intro, a title, a CTA. The words are the caller's; Teletubby never writes
   * them.
   */
  write_script: z.object({
        name: z.string().trim().min(1).describe('what the talent sees in the picker, e.g. "Intro — v2"'),
        text: z
          .string()
          .min(1)
          .describe('the script, verbatim; paragraphs are separated by a blank line'),
        id: slug
          .optional()
          .describe(
            'defaults to the slug of name; an existing id is REPLACED in place. With variant, only that variant is replaced',
          ),
        video: projectName
          .nullish()
          .describe('optional D15 video tag — the videos/<name>/ folder name, verbatim'),
        project: projectName
          .optional()
          .describe('must equal the open project if given; the script always lands in the open one'),
        takeaway: z.string().optional().describe('defaults to name'),
        source: z.string().optional().describe('where the text came from, e.g. "chat over hub/transcripts"'),
        triggers: z
          .object({
            style: z.enum(TRIGGER_STYLES),
            items: z
              .array(z.object({ text: z.string().min(1), paragraph: z.number().int().positive() }))
              .min(2),
          })
          .optional()
          .describe('optional column-2 words, each bound to a 1-based paragraph number by the caller'),
        chapters: z
          .array(
            z.object({
              name: z.string().trim().min(1).describe('the column-1 heading for this chapter'),
              paragraph: z.number().int().positive().describe('1-based paragraph the chapter starts at'),
            }),
          )
          .optional()
          .describe(
            'optional column-1 headings: the first starts at paragraph 1, starts strictly increase, each runs to the next; ' +
              'absent → one topic named after the script. Paragraph numbers stay global',
          ),
        variant: z
          .object({
            id: z
              .string()
              .regex(/^[a-z0-9][a-z0-9\-/.]*$/i, 'a variant id is a slug (a-z 0-9 - / .)')
              .describe('stable for this variant; the same id updates it, a new id adds another'),
            label: z.string().trim().min(1).max(80).describe('free text shown on the selector'),
            version: z
              .number()
              .int()
              .positive()
              .describe("the publisher's version number for these words; a lower one than held is refused"),
          })
          .optional()
          .describe(
            'a published story variant: only this variant of the script is written, the others are kept',
          ),
        ...commandEnvelope,
      }),

  update_script: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        title: z.string().min(1).optional(),
        takeaway: z.string().min(1).optional(),
        summary: z.string().min(1).optional(),
        ...commandEnvelope,
      }),

  write_transcript: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        id: slug,
        // A variant arrives only through write_script, which carries its label and version.
        kind: z.enum(TRANSCRIPT_KINDS.filter((kind) => kind !== 'variant') as ['provenance', 'cadence']),
        corpus: slug,
        talentId: slug.nullish(),
        source: z.string().min(1),
        topics: z.array(majorInput).min(1),
        /** Trigger sets are written separately; an existing set is preserved. */
        ...commandEnvelope,
      }),

  write_trigger_set: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        transcriptId: slug.optional(),
        style: z.enum(TRIGGER_STYLES),
        authoredBy: z.enum(['hand', 'agent']).default('agent'),
        note: z.string().optional(),
        triggers: z.array(triggerInput).min(2),
        ...commandEnvelope,
      }),

  upsert_talent: z.object({
        id: slug,
        name: z.string().min(1),
        envelope: z.object({
          wordsMin: z.number().int().nonnegative(),
          wordsMax: z.number().int().positive(),
          breathGroupMeanMin: z.number().nonnegative(),
          breaksPer100Max: z.number().nonnegative(),
          sentenceSdMin: z.number().nonnegative(),
          emDashMax: z.number().int().nonnegative(),
          antiVoice: z.array(z.string().min(1)).default([]),
          bookends: z.array(z.string().min(1)).default([]),
          // Never guessable. An envelope with no provenance is a number
          // someone will later port to another talent because nothing said
          // whose it was.
          source: z.string().min(1),
        }),
        ...commandEnvelope,
      }),

  save_rig: z.object({
        id: slug,
        label: z.string().min(1),
        layout: layoutInput,
        ...commandEnvelope,
      }),

  rename_rig: z.object({ id: slug, label: z.string().min(1), ...commandEnvelope }),

  remember_layout: z.object({
        layout: layoutInput,
        rigId: slug.nullish(),
        // The talent's place — script, corpus, style, paragraph — so a reload
        // puts the same words back in front of them (2026-08-31, recording day:
        // every dev reload was throwing away where David was mid-take). Stored
        // as given: ids that stop existing are resolved at RESTORE time, where
        // the current data is, not at write time.
        position: z
          .object({
            setId: slug.nullable(),
            scriptId: slug.nullable(),
            transcriptId: slug.nullable(),
            style: z.enum(TRIGGER_STYLES).nullable(),
            paragraphId: slug.nullable(),
          })
          .nullish(),
      }),

  delete_trigger_set: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        transcriptId: slug.optional(),
        style: z.enum(TRIGGER_STYLES),
        ...commandEnvelope,
      }),

  delete_script: z.object({
        setId: slug.optional(),
        scriptId: slug.optional(),
        ...commandEnvelope,
      }),

  set_export_to_project: z.object({ setId: slug, ...commandEnvelope }),

  approve_pending: z.object({ pendingId: z.string().min(1) }),

  delete_rig: z.object({ id: slug, ...commandEnvelope }),

  stage_select: z.object({
        setId: slug.describe('the set to put on stage (set.list / set.get)'),
        scriptId: slug.optional().describe('a script in that set; omitted → the set opens at its default script'),
        variantId: slug
          .optional()
          .describe('a published variant of that script; needs scriptId. Already on stage → nothing happens, unless reload'),
        reload: z
          .boolean()
          .optional()
          .describe('already on stage: make the window re-read it and announce the change (a re-send must show). Never moves the talent'),
        dryRun: z.boolean().optional(),
      }),
  stage_get: z.object({}),

  system_describe: z.object({}),
  system_status: z.object({}),
  voice_selftest: z.object({}),
  voice_status: z.object({}),
  voice_position: z.object({}),
  system_show: z.object({ dryRun: z.boolean().optional() }),
  system_quit: z.object({
        force: z.boolean().optional().describe('quit even while busy — a person only, never an agent'),
        dryRun: z.boolean().optional(),
      }),
  system_restart: z.object({
        force: z.boolean().optional().describe('restart even while busy — a person only, never an agent'),
        dryRun: z.boolean().optional(),
      }),
} satisfies Record<string, z.ZodObject>;

/** The same map, looked up by a verb name only known at run time. */
export const INPUT_BY_NAME: Readonly<Record<string, z.ZodObject>> = INPUT;

export interface InputField {
  name: string;
  type: string;
  required: boolean;
  /**
   * Present when omitting the field APPLIES A VALUE rather than leaving it
   * absent. The case that demanded it: write_trigger_set.authoredBy defaults
   * to 'agent' — on the one field where provenance is the whole point, a
   * caller reading only `required: false` could not tell that omission stamps
   * the work as agent-authored (2026-09-02).
   */
  default?: unknown;
  note?: string;
}

/**
 * The zod 4 def fields the walkers below read. `.transform()` is a `pipe` whose
 * `in` is the declared schema; `.preprocess()` is a `pipe` whose `in` is the
 * transform, so the declared schema is its `out`.
 */
interface Def {
  type: string;
  innerType?: z.ZodType;
  in?: z.ZodType;
  out?: z.ZodType;
  element?: z.ZodType;
  entries?: Record<string, string | number>;
  shape?: Record<string, z.ZodType>;
  defaultValue?: unknown;
}

const defOf = (schema: z.ZodType): Def => schema.def as unknown as Def;

/** The schema a wrapper (optional, nullable, default, pipe) wraps, if it is one. */
const innerOf = (def: Def): z.ZodType | undefined => {
  if (def.type === 'pipe') return defOf(def.in!).type === 'transform' ? def.out : def.in;
  return def.innerType;
};

const typeOf = (schema: z.ZodType, depth = 0): string => {
  const def = defOf(schema);
  switch (def.type) {
    case 'optional':
    case 'nullable':
    case 'default':
    case 'pipe':
      return typeOf(innerOf(def)!, depth);
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'enum':
      return `enum(${Object.values(def.entries ?? {}).join('|')})`;
    case 'array':
      return `array<${typeOf(def.element!, depth + 1)}>`;
    case 'object': {
      // One level of keys, then just "object" — a summary, not a JSON Schema.
      if (depth >= 2) return 'object';
      const shape = def.shape!;
      const keys = Object.keys(shape).map((k) => (shape[k].isOptional() ? `${k}?` : k));
      return `object{${keys.join(', ')}}`;
    }
    default:
      return 'unknown';
  }
};

/** The outermost .describe() wins; without one, walk in for an inner note. */
const noteOf = (schema: z.ZodType): string | undefined => {
  let current: z.ZodType | undefined = schema;
  while (current) {
    if (current.description) return current.description;
    current = innerOf(defOf(current));
  }
  return undefined;
};

/** Walk in for a ZodDefault at any wrapping depth; its value is the published default. */
const defaultOf = (schema: z.ZodType): unknown => {
  let current: z.ZodType | undefined = schema;
  while (current) {
    const def = defOf(current);
    if (def.type === 'default') return def.defaultValue;
    current = innerOf(def);
  }
  return undefined;
};

export const describeInput = (schema: z.ZodObject): InputField[] =>
  Object.entries(schema.shape).map(([name, field]) => {
    const note = noteOf(field);
    const fallback = defaultOf(field);
    return {
      name,
      type: typeOf(field),
      required: !field.isOptional(),
      ...(fallback !== undefined ? { default: fallback } : {}),
      ...(note ? { note } : {}),
    };
  });
