#!/usr/bin/env node
/**
 * `teletubby` — a thin CLI over the running app's control surface.
 *
 * DELIBERATELY STUPID. Every command is a `fetch()` against
 * http://127.0.0.1:7111; there is no business logic in this file and there
 * never should be. Open Design's CLI is 10,394 lines and holds none either —
 * that is what makes it impossible for the CLI and the UI to drift apart.
 *
 * What it is NOT: a second way to do things. If a verb is missing here it is
 * missing from the capability catalog, and that is where to add it.
 *
 * Verbs go through fli-core's one CLI (`fli teletubby …`, v0.59.0+): help from the
 * live manifest, typed flags, fences, exit 0 ok · 1 refused · 2 usage · 3 not
 * running. Only `health` (no token, not a verb) is answered here.
 *
 *   teletubby help [family [verb]]                  every verb (= fli teletubby help)
 *   teletubby script get --script-id kybernesis-phase-1/01 [--json]
 *   teletubby health
 *   teletubby call get_script --input '{"scriptId":"kybernesis-phase-1/01"}'
 *       the old form, still accepted: the snake name is an x-alias fli resolves,
 *       --input becomes --json, and it prints the {ok,…} answer as before
 *   teletubby capabilities                          → "now: teletubby help", then help
 *
 * The app must be running. That is inherent, not a defect — the control surface
 * lives inside the window's process, and the health route says so plainly
 * rather than letting a caller guess.
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_PORT = 7111;

/**
 * Discovery, in the order a caller would expect: explicit env, then the file
 * the running app wrote. The port and token are resolved from ONE source so
 * they cannot disagree with what the app is actually serving.
 */
function discover() {
  const path =
    process.env.TELETUBBY_CONTROL_FILE ??
    join(homedir(), 'Library', 'Application Support', 'teletubby', 'control.json');

  let file = {};
  try {
    file = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    // Absent is normal — the app may simply not be running. Say so later, with
    // the path, rather than failing here with a stack trace.
  }

  return {
    url: process.env.TELETUBBY_URL ?? `http://127.0.0.1:${file.port ?? DEFAULT_PORT}`,
    token: process.env.TELETUBBY_TOKEN ?? file.token ?? null,
    path,
  };
}

const die = (message, code = 1) => {
  process.stderr.write(`${message}\n`);
  process.exit(code);
};

const print = (value) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);

async function request(method, route, body) {
  const { url, token, path } = discover();
  if (!token && route !== '/api/health')
    die(
      `No control token. Is Teletubby running?\n` +
        `  looked in: ${path}\n` +
        `  override with TELETUBBY_TOKEN / TELETUBBY_URL`,
    );

  let response;
  try {
    response = await fetch(`${url}${route}`, {
      method,
      headers: {
        'content-type': 'application/json',
        // Who is calling, by name (fli-core). The CLI is `cli` unless told
        // otherwise; an agent driving it should say `--as agent:<name>`. A
        // human name is refused by the app: nothing over HTTP is a person.
        'x-fli-principal': process.env.TELETUBBY_AS ?? 'cli',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    die(`Cannot reach Teletubby at ${url} — is the app running?\n  ${error.message}`);
  }

  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    die(`Teletubby returned non-JSON (${response.status}):\n${text}`);
  }
  return { status: response.status, payload };
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) flags[argv[i].slice(2)] = argv[++i];
    else positional.push(argv[i]);
  }
  return { positional, flags };
}

const USAGE = `teletubby — drive the running Teletubby app (a shortcut onto fli teletubby)

  help [family [verb]]         Every verb, by family (= fli teletubby help)
  <family> <verb> [--k v …]    Call one; --json for the {ok,…} answer, --json '{…}' for the whole input
                               [--as agent:<name>] [--dry-run] [--idempotency-key <key>] [--read-only]
  health                       Is the app up? (no token needed)
  call <capability> [--input <json>] [--idempotency-key <key>] [--as agent:<name>]
                               The old form: still works (snake names are aliases)

Environment:
  TELETUBBY_CONTROL_FILE  where the running app's control.json is (passed to fli as --control)
  TELETUBBY_URL + TELETUBBY_TOKEN  reach an app by hand (a temporary control file is handed to fli)
  TELETUBBY_AS            who you are (default cli); --as wins
`;

// Everything that is a verb goes to fli. TELETUBBY_* reach it as a control file and --as.
async function fli(args) {
  const bin = fileURLToPath(new URL('../node_modules/.bin/fli', import.meta.url));
  let control = process.env.TELETUBBY_CONTROL_FILE;
  let scratch;
  if (process.env.TELETUBBY_URL && process.env.TELETUBBY_TOKEN) {
    scratch = mkdtempSync(join(tmpdir(), 'teletubby-cli-'));
    control = join(scratch, 'control.json');
    writeFileSync(control, JSON.stringify({ url: process.env.TELETUBBY_URL, port: Number(new URL(process.env.TELETUBBY_URL).port), token: process.env.TELETUBBY_TOKEN }), { mode: 0o600 });
  }
  const extra = [
    ...(control && !args.includes('--control') ? ['--control', control] : []),
    ...(process.env.TELETUBBY_AS && !args.includes('--as') ? ['--as', process.env.TELETUBBY_AS] : []),
  ];
  // Async spawn, never spawnSync: a test may host the control server in the same process as this CLI's parent.
  const child = spawn(process.execPath, [bin, 'teletubby', ...args, ...extra], { stdio: 'inherit' });
  const code = await new Promise((done) => child.on('close', (c, signal) => done(signal ? 1 : (c ?? 1))));
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  process.exitCode = code;
}

const argv = process.argv.slice(2);
const command = argv[0];

if (command === 'health') {
  const { status, payload } = await request('GET', '/api/health');
  print(payload);
  // exitCode, never process.exit(): exit() kills the process before stdout
  // drains to a pipe, truncating large payloads at the pipe buffer.
  process.exitCode = status === 200 ? 0 : 1;
} else if (command === '-h') {
  process.stdout.write(USAGE);
} else if (command === undefined || command === '--help') {
  process.stdout.write(USAGE);
  await fli(['help']);
} else if (command === 'capabilities') {
  process.stderr.write('now: teletubby help (= fli teletubby help); --json for the manifest view\n');
  await fli(['help', ...argv.slice(1)]);
} else if (command === 'call') {
  const { positional, flags } = parseArgs(argv.slice(1));
  const [capability, ...stray] = positional;
  if (!capability) die(`Which capability? Run "teletubby help" to list them.`);
  /*
   * ⚠️ REFUSE A STRAY POSITIONAL RATHER THAN DROPPING IT. A bare
   * `teletubby call get_set '{...}'` used to be silently discarded and came back
   * `not_found: no set specified`, which reads like missing data. Absence and
   * failure must never look the same.
   */
  if (stray.length) {
    const looksLikeJson = stray[0].trimStart().startsWith('{');
    die(
      `Unexpected argument ${JSON.stringify(stray[0])} after "${capability}".` +
        (looksLikeJson ? `\n\nInput goes in --input, or it is ignored:\n  teletubby call ${capability} --input '${stray[0]}'` : `\n\n${USAGE}`),
    );
  }
  if (flags.input !== undefined) {
    try {
      JSON.parse(flags.input);
    } catch (error) {
      die(`--input is not valid JSON: ${error.message}`);
    }
  }
  await fli([
    capability,
    ...(flags.input !== undefined ? ['--json', flags.input] : ['--json']),
    ...(flags['idempotency-key'] ? ['--idempotency-key', flags['idempotency-key']] : []),
    ...(flags.as ? ['--as', flags.as] : []),
  ]);
} else {
  await fli(argv);
}
