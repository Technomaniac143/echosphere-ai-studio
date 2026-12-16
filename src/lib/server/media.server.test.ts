import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANAM_CAST,
  ANAM_PANEL_CAST,
  AvatarUnavailableError,
  anamSessionSeconds,
  mintAnamSessionToken,
} from "./anam.server";
import {
  RealtimeUnavailableError,
  STT_BOT_UID,
  agoraSttConfigured,
  channelFor,
  rtcJoinInfo,
  startTranscription,
  stopTranscription,
} from "./agora.server";

// Fake credentials: shaped like the real ones (32 hex chars), valid for nothing.
const FAKE_HEX = "0123456789abcdef".repeat(2);
const FAKE = {
  ANAM_API_KEY: "test-anam-key",
  AGORA_APP_ID: FAKE_HEX,
  AGORA_APP_CERTIFICATE: [...FAKE_HEX].reverse().join(""),
  AGORA_CUSTOMER_ID: "test-customer",
  AGORA_CUSTOMER_SECRET: "test-secret",
};
const INTERVIEW = "0b4f2f8e-7f2a-4a4c-9f1e-2d3c4b5a6978";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(status: number, body: unknown) {
  return vi.fn(async (..._args: Parameters<typeof fetch>) => jsonResponse(status, body));
}

function sentBody(fetchMock: ReturnType<typeof mockFetch>): Record<string, any> {
  const init = fetchMock.mock.calls[0]![1]!;
  return JSON.parse(String(init.body)) as Record<string, any>;
}

beforeEach(() => {
  for (const [k, v] of Object.entries(FAKE)) vi.stubEnv(k, v);
  vi.stubEnv("ANAM_AVATAR_MODE", "");
  vi.stubEnv("ANAM_SESSION_SECONDS", "");
  vi.stubEnv("AGORA_STT_ENABLED", "");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Anam session tokens", () => {
  it("mints a token for the shared panel avatar with Anam's LLM turned off", async () => {
    const fetchMock = mockFetch(200, { sessionToken: "tok" });
    const session = await mintAnamSessionToken({ id: "maya", name: "Maya" }, fetchMock);

    expect(session).toEqual({ sessionToken: "tok", maxSessionSeconds: 180 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.anam.ai/v1/auth/session-token");
    expect((init!.headers as Record<string, string>)["Authorization"]).toBe("Bearer test-anam-key");
    const { personaConfig } = sentBody(fetchMock);
    expect(personaConfig).toMatchObject({
      avatarId: ANAM_PANEL_CAST.avatarId,
      voiceId: ANAM_PANEL_CAST.voiceId,
      llmId: "CUSTOMER_CLIENT_V1",
      skipGreeting: true,
      maxSessionLengthSeconds: 180,
    });
  });

  it("uses each persona's own face and voice in per-persona mode", async () => {
    vi.stubEnv("ANAM_AVATAR_MODE", "per-persona");
    vi.stubEnv("ANAM_SESSION_SECONDS", "1800");
    const fetchMock = mockFetch(200, { sessionToken: "tok" });
    await mintAnamSessionToken({ id: "daniel", name: "Daniel" }, fetchMock);
    const { personaConfig } = sentBody(fetchMock);
    expect(personaConfig).toMatchObject({
      name: "Daniel",
      ...ANAM_CAST.daniel,
      maxSessionLengthSeconds: 1800,
    });
  });

  it("gives every persona a distinct avatar and voice", () => {
    const casts = Object.values(ANAM_CAST);
    expect(new Set(casts.map((c) => c.avatarId)).size).toBe(casts.length);
    expect(new Set(casts.map((c) => c.voiceId)).size).toBe(casts.length);
  });

  it("ignores session lengths below a minute", () => {
    vi.stubEnv("ANAM_SESSION_SECONDS", "10");
    expect(anamSessionSeconds()).toBe(180);
  });

  it("reports a missing key or a rejected request without leaking details", async () => {
    vi.stubEnv("ANAM_API_KEY", "");
    await expect(mintAnamSessionToken({ id: "alex", name: "Alex" })).rejects.toThrow(
      AvatarUnavailableError,
    );

    vi.stubEnv("ANAM_API_KEY", FAKE.ANAM_API_KEY);
    const rejected = mockFetch(401, { error: "bad key" });
    await expect(mintAnamSessionToken({ id: "alex", name: "Alex" }, rejected)).rejects.toThrow(
      "rejected credentials",
    );
    const empty = mockFetch(200, {});
    await expect(mintAnamSessionToken({ id: "alex", name: "Alex" }, empty)).rejects.toThrow(
      "no token returned",
    );
  });
});

describe("Agora RTC tokens", () => {
  it("signs a publisher token for the interview channel", () => {
    const info = rtcJoinInfo(INTERVIEW);
    expect(info.appId).toBe(FAKE.AGORA_APP_ID);
    expect(info.channel).toBe(`es-${INTERVIEW}`);
    expect(info.channel.length).toBeLessThanOrEqual(64);
    expect(info.uid).toBeGreaterThanOrEqual(10_000);
    expect(info.uid).not.toBe(STT_BOT_UID);
    expect(info.token.startsWith("007")).toBe(true); // AccessToken2
  });

  it("needs a valid App ID and certificate", () => {
    vi.stubEnv("AGORA_APP_ID", "not-an-app-id");
    expect(() => rtcJoinInfo(INTERVIEW)).toThrow("invalid App ID or certificate");
    vi.stubEnv("AGORA_APP_ID", FAKE.AGORA_APP_ID);
    vi.stubEnv("AGORA_APP_CERTIFICATE", "");
    expect(() => rtcJoinInfo(INTERVIEW)).toThrow(RealtimeUnavailableError);
  });
});

describe("Agora Real-Time STT", () => {
  it("starts an agent that transcribes only the candidate, as JSON captions", async () => {
    const fetchMock = mockFetch(200, { agent_id: "agent-1", status: "RUNNING" });
    const agent = await startTranscription(channelFor(INTERVIEW), 123456, fetchMock);

    expect(agent).toEqual({ agentId: "agent-1", botUid: STT_BOT_UID });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      `https://api.agora.io/api/speech-to-text/v1/projects/${FAKE.AGORA_APP_ID}/join`,
    );
    const auth = (init!.headers as Record<string, string>)["Authorization"]!;
    expect(Buffer.from(auth.replace("Basic ", ""), "base64").toString()).toBe(
      "test-customer:test-secret",
    );
    const body = sentBody(fetchMock);
    expect(body["languages"]).toEqual(["en-US"]);
    expect(body["name"].length).toBeLessThanOrEqual(64);
    expect(body["rtcConfig"]).toMatchObject({
      channelName: `es-${INTERVIEW}`,
      pubBotUid: String(STT_BOT_UID),
      subscribeAudioUids: ["123456"],
      enableJsonProtocol: true,
    });
    expect(body["rtcConfig"].pubBotToken.startsWith("007")).toBe(true);
  });

  it("fails cleanly when STT is not enabled for the project", async () => {
    const fetchMock = mockFetch(400, { reason: "ServiceNotEnabled" });
    await expect(startTranscription("es-x", 123456, fetchMock)).rejects.toThrow(
      RealtimeUnavailableError,
    );
  });

  it("stops an agent and tolerates one that already ended", async () => {
    const fetchMock = mockFetch(404, {});
    await expect(stopTranscription("agent-1", fetchMock)).resolves.toBeUndefined();
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/\/agents\/agent-1\/leave$/);
  });

  it("can be switched off or left unconfigured", () => {
    expect(agoraSttConfigured()).toBe(true);
    vi.stubEnv("AGORA_STT_ENABLED", "false");
    expect(agoraSttConfigured()).toBe(false);
    vi.stubEnv("AGORA_STT_ENABLED", "");
    vi.stubEnv("AGORA_CUSTOMER_SECRET", "");
    expect(agoraSttConfigured()).toBe(false);
  });
});
