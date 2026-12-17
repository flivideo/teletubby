/**
 * Voice-follow, renderer side. OFF by default. When on: mic → 16 kHz PCM → main (Groq, Apple
 * fallback) → text back → the aligner → the prompter steps FORWARD. Any other move of the
 * position (a ↓/↑ press, a jump, a script change) re-anchors the aligner there and tells main to
 * forget the audio so far, so a manual press always wins.
 */
import { create } from 'zustand';
import { createStallWatchdog } from '../../core/voice-watchdog';
import { createVoiceDriver, type VoiceCursor, type VoiceDriver } from '../../core/voice-driver';
import { paragraphsOf } from '@shared/domain';
import type { VoiceEngine, VoiceEvent, VoiceReport } from '@shared/voice';
import { activeBeats, currentTranscript, useProm } from './store';

export type VoiceState = 'off' | 'starting' | 'following' | 'waiting' | 'lost' | 'error';

interface VoiceStore {
  on: boolean;
  state: VoiceState;
  engine: VoiceEngine | null;
  note: string | null;
  /**
   * The aligner's word cursor (paragraph + index of the next unsaid spoken word), or null when
   * voice is off. ParagraphZone tints by it — only when it is in the paragraph on screen.
   */
  cursor: VoiceCursor | null;
  /** Bumps on every re-anchor (a manual press): the in-beat scroll may then go back. */
  anchorSeq: number;
  /** `source` is only for the log: which hand flipped it (the V key or the chip). */
  toggle: (source?: 'key' | 'chip') => void;
}

/** "Following" = the aligner confirmed progress recently; otherwise listening and waiting. */
const FOLLOW_WINDOW_MS = 8000;

export const useVoice = create<VoiceStore>((set, get) => ({
  on: false,
  state: 'off',
  engine: null,
  note: null,
  cursor: null,
  anchorSeq: 0,
  toggle: (source) => {
    const on = !get().on;
    vlog('toggle', { source: source ?? 'unknown', on });
    set({ on });
  },
}));

/** One voice-path line into main's `.logs/app.log`. Never throws — logging must not reach the talent. */
function vlog(event: string, detail?: Record<string, unknown>): void {
  try {
    window.appytron?.logVoice?.(event, detail);
  } catch {
    /* ignore */
  }
}

const sameCursor = (a: VoiceCursor | null, b: VoiceCursor | null): boolean =>
  a === b || (!!a && !!b && a.paragraphId === b.paragraphId && a.wordInParagraph === b.wordInParagraph);

/** Publish the cursor only when it moved — every partial would otherwise re-render the zone. */
function publishCursor(cursor: VoiceCursor | null, reanchored = false): void {
  const v = useVoice.getState();
  if (!reanchored && sameCursor(v.cursor, cursor)) return;
  useVoice.setState({ cursor, ...(reanchored ? { anchorSeq: v.anchorSeq + 1 } : {}) });
}

/** Recogniser vocabulary hint: the nearest ≤50 upcoming 5+-letter words. */
const HINT_WORDS = 50;
const HINT_MIN_LETTERS = 5;

const describeError = (e: unknown): string =>
  e instanceof Error ? (e.name && e.name !== 'Error' ? `${e.name}: ${e.message}` : e.message) : String(e);

let mic: { stop: () => void } | null = null;

async function startMic(send: (pcm: ArrayBuffer) => void): Promise<{ stop: () => void }> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false },
    });
  } catch (e) {
    vlog('mic.getUserMedia.failed', { error: describeError(e) });
    throw new Error(`microphone: ${describeError(e)}`);
  }
  const track = stream.getAudioTracks()[0];
  vlog('mic.getUserMedia.ok', { device: track?.label ?? null, sampleRate: track?.getSettings().sampleRate ?? null });
  const ctx = new AudioContext({ sampleRate: 16000 });
  // An AudioContext can come up 'suspended' (no user gesture); then onaudioprocess never fires.
  if (ctx.state !== 'running') {
    vlog('mic.audioContext', { state: ctx.state, action: 'resume' });
    await ctx.resume().catch((e: unknown) => vlog('mic.audioContext.resumeFailed', { error: describeError(e) }));
  }
  vlog('mic.audioContext', { state: ctx.state, sampleRate: ctx.sampleRate });
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.onaudioprocess = (e) => {
    const f = e.inputBuffer.getChannelData(0);
    const out = new Int16Array(f.length);
    for (let i = 0; i < f.length; i++) out[i] = Math.max(-1, Math.min(1, f[i]!)) * 0x7fff;
    send(out.buffer);
  };
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  return {
    stop: () => {
      node.onaudioprocess = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}

/** What the talent's side of the store looked like: the three things that put the aligner somewhere else. */
export interface Placement {
  step: number;
  scriptId: string | null;
  contentSeq: number;
}

/**
 * Must the aligner re-anchor? Yes when the position moved by any hand but voice's own (a press, a jump,
 * a new script staged by an agent), or when the WORDS under the talent changed (a script re-sent while
 * Teletubby is open). Voice's own advance never re-anchors it.
 */
export function needsReanchor(prev: Placement, next: Placement, selfMove: boolean, voiceOn: boolean): boolean {
  if (selfMove || !voiceOn) return false;
  return next.step !== prev.step || next.scriptId !== prev.scriptId || next.contentSeq !== prev.contentSeq;
}

export function attachVoiceFollow(): () => void {
  const api = window.appytron;
  // The door's snapshot (voice_status / voice_position): sent when something it shows changed.
  let lastHeardWords: string[] = [];
  let lastReport = '';
  const report = (): void => {
    const v = useVoice.getState();
    const r: VoiceReport = {
      on: v.on,
      state: v.state,
      engine: v.engine,
      lastError: v.state === 'error' ? v.note : null,
      position: v.cursor ? { paragraphId: v.cursor.paragraphId, wordInParagraph: v.cursor.wordInParagraph } : null,
      lastHeard: v.on ? lastHeardWords : [],
    };
    const key = JSON.stringify(r);
    if (key === lastReport) return;
    lastReport = key;
    try {
      api.reportVoice?.(r);
    } catch {
      /* never reaches the talent */
    }
  };
  const offReport = useVoice.subscribe(report);
  report();
  let driver: VoiceDriver | null = null;
  let driverKey = '';
  let selfMove = false;
  let lastAdvanceAt = 0;
  let startFailed = false;

  const paragraphAtStep = (): string | null => {
    const s = useProm.getState();
    return activeBeats(s)[s.step]?.paragraphId ?? null;
  };

  const ensureDriver = (): VoiceDriver | null => {
    const s = useProm.getState();
    const t = currentTranscript(s);
    if (!t) return null;
    const key = `${s.scriptId}|${t.id}`;
    if (!driver || key !== driverKey) {
      driver = createVoiceDriver(
        paragraphsOf(t).map((p) => ({ id: p.id, text: p.text })),
        paragraphAtStep(),
      );
      driverKey = key;
      publishCursor(driver.cursor, true);
      sendHints(driver);
    }
    return driver;
  };

  // Hints follow the cursor: sent on every (re)build and every paragraph the voice moves into,
  // so the file the Apple helper re-reads at each recognition-task start is always near.
  let hintsAt: string | null = null;
  function sendHints(d: VoiceDriver): void {
    if (!useVoice.getState().on) return;
    hintsAt = d.paragraphId;
    void api.voiceControl({ action: 'hints', words: d.hints(HINT_WORDS, HINT_MIN_LETTERS) });
  }

  const setStatus = (state: VoiceState, engine?: VoiceEngine | null, note?: string | null): void =>
    useVoice.setState((v) => ({ state, engine: engine === undefined ? v.engine : engine, note: note ?? null }));

  let lastHeardAt = 0;
  /** Honest chip: 'following' only while the aligner has actually confirmed progress recently. */
  function setFollowState(engine: VoiceEngine | null | undefined, lost: boolean): void {
    const recent = Date.now() - lastAdvanceAt < FOLLOW_WINDOW_MS;
    if (lost && !recent)
      setStatus('lost', engine, 'heard you, but cannot place you in the script — press ↓/↑ or read on from the shown paragraph');
    else setStatus(recent ? 'following' : 'waiting', engine);
  }

  // Status events only fire on a text event, so a silent recogniser would leave "following" up
  // forever. Downgrade on a clock: never "on" while it is not following.
  const watchdog = setInterval(() => {
    const v = useVoice.getState();
    if (!v.on || v.state !== 'following') return;
    if (Date.now() - lastAdvanceAt >= FOLLOW_WINDOW_MS) {
      vlog('status.downgraded', { from: 'following', sinceAdvanceMs: Date.now() - lastAdvanceAt, sinceHeardMs: Date.now() - lastHeardAt });
      setStatus('waiting', v.engine, lastHeardAt === 0 || Date.now() - lastHeardAt > FOLLOW_WINDOW_MS ? 'no speech heard' : null);
    }
  }, 1000);

  // v3 stall watchdog: words keep arriving but the cursor has not moved for ~4 s -> look for the last heard words in the
  // next few lines (driver.reanchorStall). Forward only, never on a re-read. Every attempt is logged. (The helper-silence
  // half, a restart, lives in main: voice-session.ts, because only main hears the microphone.)
  const stallDog = createStallWatchdog();
  const stallTimer = setInterval(() => {
    const d = driver;
    if (!d || !useVoice.getState().on) return;
    const now = Date.now();
    for (const a of stallDog.check(now)) {
      if (a.kind !== 'reanchor') continue;
      const r = d.reanchorStall(now);
      const advancedWord = r.reason === 'advanced';
      stallDog.reanchored(now, advancedWord);
      if (advancedWord) stallDog.moved(now);
      vlog('watchdog.reanchor', { stalledMs: Math.round(a.stalledMs), moved: advancedWord, paragraphId: r.paragraphId, word: r.cursor?.wordInParagraph ?? null });
      if (!advancedWord) continue;
      publishCursor(r.cursor);
      if (r.paragraphId !== hintsAt) sendHints(d);
      if (r.advanced && r.paragraphId) {
        selfMove = true;
        try {
          if (useProm.getState().voiceAdvance(r.paragraphId)) lastAdvanceAt = Date.now();
        } finally {
          selfMove = false;
        }
      }
      report();
    }
  }, 1000);

  const offVoice = api.onVoiceEvent((event: VoiceEvent) => {
    if (!useVoice.getState().on) {
      if (event.type === 'status' && event.state !== 'off') vlog('event.ignored', { reason: 'voice off', state: event.state });
      return;
    }
    if (event.type === 'status') {
      if (event.state === 'listening') setStatus('waiting', event.engine);
      else if (event.state === 'fallback')
        setStatus('waiting', event.engine, `${event.engine} failed — switching to fallback`);
      else if (event.state === 'error') setStatus('error', null, event.error ?? 'voice unavailable');
      return;
    }
    const d = ensureDriver();
    if (!d) {
      vlog('aligner.noScript', { chars: event.text.length });
      setStatus('error', event.engine, 'no transcript open — voice has nothing to follow');
      return;
    }
    lastHeardAt = Date.now();
    lastHeardWords = event.text.trim().split(/\s+/).slice(-8);
    const t0 = performance.now();
    const r = d.hear(event.text, Date.now());
    const hearMs = performance.now() - t0;
    stallDog.heard(Date.now(), event.text);
    if (r.reason === 'advanced') stallDog.moved(Date.now());
    publishCursor(r.cursor);
    if (r.paragraphId !== hintsAt) sendHints(d);
    let moved = false;
    if (r.advanced && r.paragraphId) {
      selfMove = true;
      try {
        moved = useProm.getState().voiceAdvance(r.paragraphId);
        if (moved) lastAdvanceAt = Date.now();
      } finally {
        selfMove = false;
      }
    }
    // A stall must explain itself: what was heard against what the aligner was waiting for.
    const stalledNow = !r.advanced && r.reason !== 'end' && r.stalled > 0;
    vlog('aligner.step', {
      engine: event.engine,
      chars: event.text.length,
      reason: r.reason,
      paragraphId: r.paragraphId,
      word: r.cursor?.wordInParagraph ?? null,
      advanced: r.advanced,
      moved,
      how: r.how,
      lost: r.lost,
      stalled: r.stalled,
      hearMs: Number(hearMs.toFixed(1)),
      ...(stalledNow
        ? { heardTail: event.text.trim().split(/\s+/).slice(-8).join(' '), expected: d.expected(6).join(' ') }
        : {}),
    });
    setFollowState(event.engine, r.lost);
    report();
  });

  // Any position change that is not ours is the talent's own hand: re-anchor, forget the audio.
  const placement = (): Placement => {
    const st = useProm.getState();
    return { step: st.step, scriptId: st.scriptId, contentSeq: st.contentSeq };
  };
  let last = placement();
  const offStore = useProm.subscribe((s) => {
    // New words under the talent are a re-anchor too: the driver holds the old text.
    const now: Placement = { step: s.step, scriptId: s.scriptId, contentSeq: s.contentSeq };
    const reanchor = needsReanchor(last, now, selfMove, useVoice.getState().on);
    last = now;
    if (!reanchor) return;
    driver = null; // rebuilt lazily from the new position
    stallDog.moved(Date.now()); // a press is a move: the stall clock starts again
    ensureDriver();
    vlog('reanchor', { step: s.step, scriptId: s.scriptId });
    void api.voiceControl({ action: 'reset' });
  });

  const offToggle = useVoice.subscribe((v, prev) => {
    if (v.on === prev.on) return;
    if (v.on) {
      setStatus('starting', null);
      void (async () => {
        try {
          const started = await api.voiceControl({ action: 'start' });
          vlog('control.start.reply', { ...started });
          if (!started.ok) throw new Error(started.error ?? 'could not start');
          mic = await startMic((pcm) => api.sendVoicePcm(pcm));
          vlog('mic.started');
          if (!ensureDriver()) vlog('aligner.noScript', { at: 'start' });
        } catch (e) {
          const message = describeError(e);
          vlog('start.failed', { error: message });
          // Error BEFORE flipping off, and the chip shows error text even when off (VoiceChip).
          setStatus('error', null, message);
          startFailed = true;
          useVoice.setState({ on: false });
        }
      })();
    } else {
      mic?.stop();
      mic = null;
      driver = null;
      useVoice.setState({ cursor: null });
      void api.voiceControl({ action: 'stop' });
      // Keep a start error visible after the flip to off; a deliberate off clears it.
      if (startFailed) startFailed = false;
      else setStatus('off', null);
    }
  });

  return () => {
    clearInterval(watchdog);
    clearInterval(stallTimer);
    offReport();
    offVoice();
    offStore();
    offToggle();
    mic?.stop();
    mic = null;
    void api.voiceControl({ action: 'stop' });
  };
}
