import { randomInt } from "node:crypto";
// agora-token is CommonJS: Node's ESM loader (Vite dev) only offers its default export.
import agoraToken from "agora-token";

/**
 * Server-only Agora helpers: RTC tokens signed with the App Certificate, and
 * the Real-Time STT REST API (Basic auth with the Customer ID and Secret).
 * Docs: https://docs.agora.io/en/realtime-media/rtc/build/authenticate-users/integrate-token-generation
 *       https://docs.agora.io/en/api-reference/api-ref/speech-to-text/join
 */
const REST_BASE = "https://api.agora.io";
const REQUEST_TIMEOUT_MS = 10_000;
/** Long enough for the longest interview; Agora warns the client before expiry. */
const TOKEN_SECONDS = 2 * 60 * 60;
/** The speech-to-text bot's uid. Candidates get uids well above it. */
export const STT_BOT_UID = 1001;

const { RtcRole, RtcTokenBuilder } = agoraToken;

export class RealtimeUnavailableError extends Error {
  constructor(reason: string) {
    super(`Live media unavailable: ${reason}`);
  }
}

function env(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

export function agoraConfigured(): boolean {
  return !!(env("AGORA_APP_ID") && env("AGORA_APP_CERTIFICATE"));
}

/** Speech-to-text needs the REST credentials, and can be switched off. */
export function agoraSttConfigured(): boolean {
  return (
    agoraConfigured() &&
    !!(env("AGORA_CUSTOMER_ID") && env("AGORA_CUSTOMER_SECRET")) &&
    env("AGORA_STT_ENABLED") !== "false"
  );
}

/** One channel per interview. A uuid keeps it well under Agora's 64-char limit. */
export function channelFor(interviewId: string): string {
  return `es-${interviewId}`;
}

/** A fresh uid per join, so two tabs of the same candidate never collide. */
export function newCandidateUid(): number {
  return randomInt(10_000, 2_000_000_000);
}

export function rtcToken(channel: string, uid: number): string {
  const appId = env("AGORA_APP_ID");
  const certificate = env("AGORA_APP_CERTIFICATE");
  if (!appId || !certificate) throw new RealtimeUnavailableError("not configured");
  // Both expiries are durations in seconds from now (AccessToken2).
  const token = RtcTokenBuilder.buildTokenWithUid(
    appId,
    certificate,
    channel,
    uid,
    RtcRole.PUBLISHER,
    TOKEN_SECONDS,
    TOKEN_SECONDS,
  );
  // The builder returns "" instead of throwing when the App ID or certificate is malformed.
  if (!token) throw new RealtimeUnavailableError("invalid App ID or certificate");
  return token;
}

export function rtcJoinInfo(interviewId: string) {
  const appId = env("AGORA_APP_ID");
  if (!appId) throw new RealtimeUnavailableError("not configured");
  const channel = channelFor(interviewId);
  const uid = newCandidateUid();
  return { appId, channel, uid, token: rtcToken(channel, uid) };
}

async function rest(
  path: string,
  body: unknown,
  fetchImpl: typeof fetch,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const id = env("AGORA_CUSTOMER_ID");
  const secret = env("AGORA_CUSTOMER_SECRET");
  const appId = env("AGORA_APP_ID");
  if (!id || !secret || !appId) throw new RealtimeUnavailableError("not configured");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchImpl(
      `${REST_BASE}/api/speech-to-text/v1/projects/${encodeURIComponent(appId)}${path}`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        },
        body: JSON.stringify(body),
      },
    );
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, json };
  } catch (e) {
    throw new RealtimeUnavailableError(
      e instanceof Error && e.name === "AbortError" ? "timed out" : "network error",
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Starts a Real-Time STT agent that transcribes only the candidate's audio
 * and pushes captions into the channel as gzipped JSON data-stream messages.
 */
export async function startTranscription(
  channel: string,
  candidateUid: number,
  fetchImpl: typeof fetch = fetch,
): Promise<{ agentId: string; botUid: number }> {
  const { status, json } = await rest(
    "/join",
    {
      // Unique per start, at most 64 characters.
      name: `${channel}-${Date.now().toString(36)}`,
      languages: ["en-US"],
      // Ends on its own if the candidate disappears without saying goodbye.
      maxIdleTime: 60,
      rtcConfig: {
        channelName: channel,
        pubBotUid: String(STT_BOT_UID),
        pubBotToken: rtcToken(channel, STT_BOT_UID),
        subscribeAudioUids: [String(candidateUid)],
        enableJsonProtocol: true,
      },
    },
    fetchImpl,
  );
  const agentId = typeof json["agent_id"] === "string" ? json["agent_id"] : null;
  if (status >= 400 || !agentId) {
    // Typical causes: STT not enabled for the project in Agora Console.
    console.warn(`[agora] speech-to-text start failed: ${status} ${String(json["reason"] ?? "")}`);
    throw new RealtimeUnavailableError("speech-to-text could not start");
  }
  return { agentId, botUid: STT_BOT_UID };
}

export async function stopTranscription(
  agentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const { status } = await rest(`/agents/${encodeURIComponent(agentId)}/leave`, {}, fetchImpl);
  // 404: already stopped (idle timeout); nothing to do.
  if (status >= 400 && status !== 404) {
    console.warn(`[agora] speech-to-text stop failed: ${status}`);
  }
}
