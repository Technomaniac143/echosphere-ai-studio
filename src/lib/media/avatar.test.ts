import { describe, expect, it, vi } from "vitest";
import { AvatarStage, type AvatarState } from "./avatar";
import type { PersonaId } from "@/lib/personas";

/** A stand-in for @anam-ai/js-sdk that plays back events like a live session. */
function fakeSdk(options: { failConnect?: boolean; speechMs?: number } = {}) {
  const clients: FakeClient[] = [];
  class FakeClient {
    listeners = new Map<string, Set<(...args: any[]) => void>>();
    talked: string[] = [];
    stopped = false;
    interrupted = false;
    addListener(event: string, cb: (...args: any[]) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(cb);
    }
    removeListener(event: string, cb: (...args: any[]) => void) {
      this.listeners.get(event)?.delete(cb);
    }
    emit(event: string, ...args: unknown[]) {
      for (const cb of [...(this.listeners.get(event) ?? [])]) cb(...args);
    }
    async streamToVideoElement() {
      if (options.failConnect) throw new Error("webrtc failed");
      queueMicrotask(() => this.emit("VIDEO_PLAY_STARTED"));
    }
    async talk(text: string) {
      this.talked.push(text);
      // The persona speaks, then reports the end of its speech.
      setTimeout(() => {
        this.emit("MESSAGE_STREAM_EVENT_RECEIVED", {
          role: "persona",
          endOfSpeech: false,
          content: text,
        });
        this.emit("MESSAGE_STREAM_EVENT_RECEIVED", {
          role: "persona",
          endOfSpeech: true,
          content: "",
        });
      }, options.speechMs ?? 5);
    }
    interruptPersona() {
      this.interrupted = true;
    }
    async stopStreaming() {
      this.stopped = true;
    }
  }
  const sdk = {
    createClient: vi.fn(() => {
      const client = new FakeClient();
      clients.push(client);
      return client;
    }),
    AnamEvent: {
      VIDEO_PLAY_STARTED: "VIDEO_PLAY_STARTED",
      CONNECTION_CLOSED: "CONNECTION_CLOSED",
      MESSAGE_STREAM_EVENT_RECEIVED: "MESSAGE_STREAM_EVENT_RECEIVED",
    },
    MessageRole: { PERSONA: "persona", USER: "user" },
  };
  return { sdk, clients };
}

function setup(
  mode: "shared" | "per-persona",
  options?: { failConnect?: boolean; speechMs?: number },
) {
  const { sdk, clients } = fakeSdk(options);
  const mint = vi.fn(async (_persona: PersonaId) => ({
    sessionToken: "tok",
    maxSessionSeconds: 180,
  }));
  const states: AvatarState[] = [];
  const stage = new AvatarStage(
    "video",
    mint,
    (s) => states.push(s),
    async () => sdk as never,
  );
  stage.setMode(mode);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  return { stage, mint, clients, states };
}

describe("AvatarStage", () => {
  it("speaks the director's exact text and waits for the end of speech", async () => {
    const { stage, clients, states } = setup("shared");
    await expect(stage.speak("alex", "Tell me about a hard bug.")).resolves.toBe("spoken");
    expect(clients[0]!.talked).toEqual(["Tell me about a hard bug."]);
    expect(states.at(-1)).toEqual({ status: "live", key: "panel" });
  });

  it("keeps one session for the whole panel in shared mode", async () => {
    const { stage, mint, clients } = setup("shared");
    await stage.speak("alex", "First question.");
    await stage.speak("maya", "Maya here, a product question.");
    expect(mint).toHaveBeenCalledTimes(1);
    expect(clients).toHaveLength(1);
    expect(clients[0]!.stopped).toBe(false);
    expect(clients[0]!.talked).toHaveLength(2);
  });

  it("switches avatars on handoff in per-persona mode", async () => {
    const { stage, mint, clients, states } = setup("per-persona");
    await stage.speak("alex", "First question.");
    await stage.speak("alex", "A follow-up.");
    await stage.speak("maya", "Maya here.");
    expect(mint.mock.calls.map((c) => c[0])).toEqual(["alex", "maya"]);
    expect(clients[0]!.stopped).toBe(true);
    expect(clients[1]!.talked).toEqual(["Maya here."]);
    expect(states.at(-1)).toEqual({ status: "live", key: "maya" });
  });

  it("opens a fresh session before the plan's session cap", async () => {
    const { stage, mint } = setup("shared");
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    await stage.speak("alex", "First.");
    now.mockReturnValue(1_000_000 + 150_000); // 2.5 of 3 minutes used
    await stage.speak("alex", "Second.");
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it("reopens a session the server closed", async () => {
    const { stage, mint, clients } = setup("shared");
    await stage.speak("alex", "First.");
    clients[0]!.emit("CONNECTION_CLOSED", "server_closed");
    await stage.speak("alex", "Second.");
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it("returns skipped when the candidate skips ahead", async () => {
    const { stage, clients } = setup("shared", { speechMs: 10_000 });
    const pending = stage.speak("alex", "A long question.");
    await vi.waitFor(() => expect(clients[0]?.talked).toHaveLength(1));
    stage.interrupt();
    await expect(pending).resolves.toBe("skipped");
    expect(clients[0]!.interrupted).toBe(true);
  });

  it("falls back, then gives up for the interview after repeated failures", async () => {
    const { stage, mint, states } = setup("shared", { failConnect: true });
    await expect(stage.speak("alex", "Hello.")).resolves.toBe("unavailable");
    expect(stage.available).toBe(true);
    await expect(stage.speak("alex", "Hello again.")).resolves.toBe("unavailable");
    expect(stage.available).toBe(false);
    expect(states.at(-1)).toEqual({ status: "unavailable", key: null });
    await expect(stage.speak("alex", "Third.")).resolves.toBe("unavailable");
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it("falls back when no token can be minted", async () => {
    const { stage, mint } = setup("shared");
    mint.mockRejectedValueOnce(new Error("Video interviewer unavailable: busy"));
    await expect(stage.speak("alex", "Hello.")).resolves.toBe("unavailable");
  });
});
