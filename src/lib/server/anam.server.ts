import type { PersonaId } from "@/lib/personas";

/**
 * Server-only Anam client: mints short-lived session tokens for the video
 * avatar of one panelist. The API key never leaves the server.
 *
 * Anam renders and speaks only. `llmId: "CUSTOMER_CLIENT_V1"` turns off
 * Anam's own language model, so the avatar says exactly the text the browser
 * sends with `talk()` (the panel director's turn) and never improvises.
 * Docs: https://anam.ai/docs/javascript-sdk/examples/custom-llm
 */
const API_URL = "https://api.anam.ai/v1/auth/session-token";
const REQUEST_TIMEOUT_MS = 10_000;

export type AnamCast = { avatarId: string; voiceId: string };

/**
 * The shared panel avatar: one face and voice host the whole panel in one
 * session (handoffs need no reconnect). Liv (home) + the "Liv" voice.
 */
export const ANAM_PANEL_CAST: AnamCast = {
  avatarId: "071b0286-4cce-4808-bee2-e642f1062de3",
  voiceId: "4bdb224b-0342-4986-9831-69a1f059103d",
};

/**
 * Stock Anam avatars and voices, one distinct face and voice per persona.
 * Used when ANAM_AVATAR_MODE=per-persona (a paid plan with more concurrency
 * makes the handoff reconnects cheap enough).
 */
export const ANAM_CAST: Record<PersonaId, AnamCast> = {
  // Gabriel (table) + "Gabriel", calm US male
  alex: {
    avatarId: "6cc28442-cccd-42a8-b6e4-24b7210a09c5",
    voiceId: "8246d9f7-827e-4a5c-8697-644ce860ca02",
  },
  // Mia (studio) + "Mia", mature US female
  maya: {
    avatarId: "edf6fdcb-acab-44b8-b974-ded72665ee26",
    voiceId: "df2aec93-4b4e-41f2-8d02-b2d615ce184a",
  },
  // Richard (table) + "Richard", deep mature US male
  daniel: {
    avatarId: "19d18eb0-5346-4d50-a77f-26b3723ed79d",
    voiceId: "e9104cf7-d163-4f89-b01a-311f2e8943d0",
  },
  // Sophie (sofa) + "Sophie", confident young US female
  sophia: {
    avatarId: "6dbc1e47-7768-403e-878a-94d7fcc3677b",
    voiceId: "1c6fa8a7-9aa4-4a17-a75e-3e5eb863fccf",
  },
  // Kevin (table) + "Kevin", energetic US male
  jordan: {
    avatarId: "ccf00c0e-7302-455b-ace2-057e0cf58127",
    voiceId: "13ba97ac-88e3-454f-8a49-6f9479dd4586",
  },
};

/**
 * Free plans end a session after 3 minutes, so the browser opens a fresh one
 * between turns before that. On a paid plan raise ANAM_SESSION_SECONDS (e.g.
 * 1800) and one session lasts the whole interview.
 */
const DEFAULT_SESSION_SECONDS = 180;

export class AvatarUnavailableError extends Error {
  constructor(reason: string) {
    super(`Video interviewer unavailable: ${reason}`);
  }
}

export function anamConfigured(): boolean {
  return !!process.env["ANAM_API_KEY"]?.trim();
}

export type AvatarMode = "shared" | "per-persona";

/** "shared" (default): one avatar for the panel. "per-persona": a face per panelist. */
export function anamAvatarMode(): AvatarMode {
  return process.env["ANAM_AVATAR_MODE"]?.trim() === "per-persona" ? "per-persona" : "shared";
}

/** How long one avatar session may stream, from ANAM_SESSION_SECONDS. */
export function anamSessionSeconds(): number {
  const configured = Number(process.env["ANAM_SESSION_SECONDS"]);
  return Number.isFinite(configured) && configured >= 60
    ? Math.floor(configured)
    : DEFAULT_SESSION_SECONDS;
}

export async function mintAnamSessionToken(
  persona: { id: PersonaId; name: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ sessionToken: string; maxSessionSeconds: number }> {
  const apiKey = process.env["ANAM_API_KEY"]?.trim();
  if (!apiKey) throw new AvatarUnavailableError("not configured");

  const shared = anamAvatarMode() === "shared";
  const cast = shared ? ANAM_PANEL_CAST : ANAM_CAST[persona.id];
  const maxSessionSeconds = anamSessionSeconds();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        // The browser starts the session right away; it needs no longer.
        expiresInSeconds: 300,
        personaConfig: {
          name: shared ? "EchoSphere panel" : persona.name,
          avatarId: cast.avatarId,
          voiceId: cast.voiceId,
          llmId: "CUSTOMER_CLIENT_V1",
          skipGreeting: true,
          maxSessionLengthSeconds: maxSessionSeconds,
        },
      }),
    });
  } catch (e) {
    throw new AvatarUnavailableError(
      e instanceof Error && e.name === "AbortError" ? "timed out" : "network error",
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // Log status only: the body can echo request details.
    console.warn(`[anam] session token request failed: ${res.status}`);
    throw new AvatarUnavailableError(
      res.status === 401 || res.status === 403
        ? "rejected credentials"
        : res.status === 429
          ? "busy"
          : `status ${res.status}`,
    );
  }
  const json = (await res.json().catch(() => ({}))) as { sessionToken?: unknown };
  if (typeof json.sessionToken !== "string" || !json.sessionToken) {
    throw new AvatarUnavailableError("no token returned");
  }
  return { sessionToken: json.sessionToken, maxSessionSeconds };
}
