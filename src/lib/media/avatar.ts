/**
 * The panel's video avatar (Anam). One avatar session streams at a time.
 *
 * - "shared" mode (default): one avatar and voice host the whole panel, so a
 *   handoff keeps the same session. Anam cannot change a session's voice or
 *   face mid-session (only speed/volume/emotion), so the UI shows who speaks.
 * - "per-persona" mode: each panelist has their own face and voice; a handoff
 *   closes the current session and opens the next panelist's.
 *
 * A session is also reopened between turns shortly before it would hit the
 * plan's session-length cap (3 minutes on Anam's Free plan).
 *
 * The avatar only renders and speaks: the session runs without Anam's LLM,
 * and `talk()` makes it say exactly the panel director's text.
 * The SDK is imported lazily so nothing runs during SSR.
 */
import type { AnamClient } from "@anam-ai/js-sdk";
import type { PersonaId } from "@/lib/personas";
import type { AvatarSession } from "@/lib/types";

export type AvatarStatus = "off" | "connecting" | "live" | "unavailable";
export type AvatarMode = "shared" | "per-persona";
/** `key` is "panel" in shared mode, else the persona whose avatar is on stage. */
export type AvatarState = { status: AvatarStatus; key: string | null };
export type SpeakResult = "spoken" | "skipped" | "unavailable";

type Sdk = typeof import("@anam-ai/js-sdk");

const CONNECT_TIMEOUT_MS = 12_000;
/** Open a fresh session when less than this is left of the current one. */
const SESSION_HEADROOM_MS = 45_000;
/** After this many failed connections in a row, stop trying for this interview. */
const MAX_FAILURES = 2;

type Live = {
  client: AnamClient;
  key: string;
  startedAt: number;
  maxMs: number;
  closed: boolean;
};

export class AvatarStage {
  private live: Live | null = null;
  private failures = 0;
  private generation = 0;
  private finishSpeech: ((result: SpeakResult) => void) | null = null;
  private sdk: Promise<Sdk> | null = null;
  private mode: AvatarMode = "shared";

  constructor(
    private readonly videoElementId: string,
    private readonly mint: (persona: PersonaId) => Promise<AvatarSession>,
    private readonly onState: (state: AvatarState) => void,
    private readonly loadSdk: () => Promise<Sdk> = () => import("@anam-ai/js-sdk"),
  ) {}

  private state: AvatarState = { status: "off", key: null };

  /** Reports state changes only, so idle calls (e.g. stop() at unmount) stay quiet. */
  private emit(next: AvatarState) {
    if (next.status === this.state.status && next.key === this.state.key) return;
    this.state = next;
    this.onState(next);
  }

  setMode(mode: AvatarMode) {
    this.mode = mode;
  }

  /** The session a persona speaks through. */
  keyFor(persona: PersonaId): string {
    return this.mode === "shared" ? "panel" : persona;
  }

  get available(): boolean {
    return this.failures < MAX_FAILURES;
  }

  /**
   * Has the persona's avatar say `text`. Resolves when it has finished
   * speaking ("spoken"), when `interrupt()` was called ("skipped"), or at once
   * with "unavailable" if no avatar could be shown, so the caller can fall
   * back to browser speech.
   */
  async speak(persona: PersonaId, text: string): Promise<SpeakResult> {
    if (!this.available || !text.trim()) return "unavailable";
    const mine = ++this.generation;

    const live = await this.ensure(persona, this.keyFor(persona), mine);
    if (mine !== this.generation) return "skipped";
    if (!live) return "unavailable";

    const sdk = await this.sdkModule();
    return new Promise<SpeakResult>((resolve) => {
      let settled = false;
      const words = text.split(/\s+/).length;
      // Safety net in case the end-of-speech event never arrives.
      const timer = setTimeout(() => finish("spoken"), 5_000 + words * 500);
      const onStream = (event: { role: string; endOfSpeech: boolean }) => {
        if (event.role === sdk.MessageRole.PERSONA && event.endOfSpeech) finish("spoken");
      };
      const finish = (result: SpeakResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        live.client.removeListener(sdk.AnamEvent.MESSAGE_STREAM_EVENT_RECEIVED, onStream);
        if (this.finishSpeech === finish) this.finishSpeech = null;
        resolve(result);
      };
      this.finishSpeech = finish;
      live.client.addListener(sdk.AnamEvent.MESSAGE_STREAM_EVENT_RECEIVED, onStream);
      live.client.talk(text).catch((e: unknown) => {
        console.warn("[avatar] talk failed", e);
        this.markClosed(live);
        finish("unavailable");
      });
    });
  }

  /** Stops the avatar mid-sentence ("Skip to my answer"). */
  interrupt() {
    this.generation++;
    try {
      if (this.live && !this.live.closed) this.live.client.interruptPersona();
    } catch {
      /* not streaming */
    }
    this.finishSpeech?.("skipped");
  }

  /** Ends the current session (handoff, leaving the room). */
  async stop() {
    this.generation++;
    this.finishSpeech?.("skipped");
    const live = this.live;
    this.live = null;
    if (live && !live.closed) {
      live.closed = true;
      await live.client.stopStreaming().catch(() => undefined);
    }
    this.emit({ status: this.available ? "off" : "unavailable", key: null });
  }

  private sdkModule(): Promise<Sdk> {
    this.sdk ??= this.loadSdk();
    return this.sdk;
  }

  private markClosed(live: Live) {
    live.closed = true;
    if (this.live === live) {
      this.live = null;
      this.emit({ status: this.available ? "off" : "unavailable", key: null });
    }
  }

  /** Returns a streaming session for the persona, opening one if needed. */
  private async ensure(persona: PersonaId, key: string, mine: number): Promise<Live | null> {
    const current = this.live;
    if (
      current &&
      !current.closed &&
      current.key === key &&
      Date.now() - current.startedAt < current.maxMs - SESSION_HEADROOM_MS
    ) {
      return current;
    }

    // Per-persona handoff, or a session near its cap: close it before opening the next.
    if (current) {
      this.live = null;
      current.closed = true;
      await current.client.stopStreaming().catch(() => undefined);
    }
    if (mine !== this.generation) return null;
    this.emit({ status: "connecting", key });

    let client: AnamClient | null = null;
    try {
      const [sdk, session] = await Promise.all([this.sdkModule(), this.mint(persona)]);
      if (mine !== this.generation) {
        this.emit({ status: "off", key: null });
        return null;
      }
      client = sdk.createClient(session.sessionToken, {
        // The candidate's microphone goes through Agora / browser speech instead.
        disableInputAudio: true,
      });
      const live: Live = {
        client,
        key,
        startedAt: Date.now(),
        maxMs: session.maxSessionSeconds * 1000,
        closed: false,
      };
      const started = client;
      const playing = new Promise<void>((resolve, reject) => {
        started.addListener(sdk.AnamEvent.VIDEO_PLAY_STARTED, () => resolve());
        started.addListener(sdk.AnamEvent.CONNECTION_CLOSED, (reason) => {
          reject(new Error(`closed: ${String(reason)}`));
          this.markClosed(live);
        });
      });
      await withTimeout(
        client.streamToVideoElement(this.videoElementId).then(() => playing),
        CONNECT_TIMEOUT_MS,
      );
      this.failures = 0;
      if (live.closed) return null;
      this.live = live;
      this.emit({ status: "live", key });
      // Skipped while connecting: keep the session for the next turn.
      return mine === this.generation ? live : null;
    } catch (e) {
      this.failures++;
      await client?.stopStreaming().catch(() => undefined);
      console.warn("[avatar] could not start the video interviewer", e);
      this.emit({ status: this.available ? "off" : "unavailable", key: null });
      return null;
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}
