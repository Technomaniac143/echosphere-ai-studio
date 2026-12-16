import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PERSONAS, PERSONA_IDS, type InterviewPlan } from "@/lib/personas";
import type { AvatarSession, RoomMedia, TranscriptionAgent } from "@/lib/types";
import { anamAvatarMode, anamConfigured, mintAnamSessionToken } from "@/lib/server/anam.server";
import {
  agoraConfigured,
  agoraSttConfigured,
  channelFor,
  rtcJoinInfo,
  startTranscription,
  stopTranscription,
} from "@/lib/server/agora.server";
import { loadInterview, type UserClient } from "@/lib/server/data.server";

/**
 * Live media for the interview room: the panel's video avatars (Anam) and the
 * candidate's camera, microphone and speech-to-text (Agora). Every credential
 * is minted here so keys never reach the browser. All of it is optional: when
 * a service is not configured or fails, the room falls back to browser speech.
 */

const IdInput = z.object({ interviewId: z.string().uuid() });

async function loadLiveInterview(supabase: UserClient, userId: string, interviewId: string) {
  const interview = await loadInterview(supabase, userId, interviewId);
  if (interview.status === "completed" || interview.status === "abandoned") {
    throw new Error("This interview has already ended.");
  }
  return interview;
}

/** Which live services the room can use, plus the candidate's RTC credentials. */
export const getRoomMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => IdInput.parse(input))
  .handler(async ({ data, context }): Promise<RoomMedia> => {
    await loadLiveInterview(context.supabase, context.userId, data.interviewId);
    let rtc: RoomMedia["rtc"] = null;
    if (agoraConfigured()) {
      try {
        rtc = rtcJoinInfo(data.interviewId);
      } catch (e) {
        console.warn(`[media] ${e instanceof Error ? e.message : "rtc token failed"}`);
      }
    }
    return {
      avatar: anamConfigured() ? anamAvatarMode() : null,
      rtc,
      transcription: !!rtc && agoraSttConfigured(),
    };
  });

/** A short-lived Anam session token for one panelist's avatar. */
export const createAvatarSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => IdInput.extend({ persona: z.enum(PERSONA_IDS) }).parse(input))
  .handler(async ({ data, context }): Promise<AvatarSession> => {
    const interview = await loadLiveInterview(context.supabase, context.userId, data.interviewId);
    const plan = interview.plan as InterviewPlan;
    if (!plan.panel.some((m) => m.persona === data.persona)) {
      throw new Error("That panelist is not on this interview.");
    }
    const persona = PERSONAS[data.persona];
    return mintAnamSessionToken({ id: persona.id, name: persona.name });
  });

/** Starts Agora speech-to-text for the candidate's microphone. */
export const startAnswerTranscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    IdInput.extend({ uid: z.number().int().min(10_000).max(2_000_000_000) }).parse(input),
  )
  .handler(async ({ data, context }): Promise<TranscriptionAgent> => {
    await loadLiveInterview(context.supabase, context.userId, data.interviewId);
    if (!agoraSttConfigured()) throw new Error("Speech-to-text is not available.");
    return startTranscription(channelFor(data.interviewId), data.uid);
  });

/** Stops the speech-to-text agent when the candidate leaves the room. */
export const stopAnswerTranscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    IdInput.extend({ agentId: z.string().min(1).max(200) }).parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    // Ownership only: the room may already be closed when this runs.
    await loadInterview(context.supabase, context.userId, data.interviewId);
    if (agoraSttConfigured()) await stopTranscription(data.agentId);
    return { ok: true };
  });
