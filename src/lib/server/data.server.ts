/**
 * Server-only data access shared by the server functions.
 * Every helper takes the signed-in user's Supabase client, so row-level
 * security still applies.
 */
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, InterviewTurnRow } from "@/integrations/supabase/types";
import { PERSONAS } from "@/lib/personas";
import { ResumeSummarySchema, TargetSchema } from "@/lib/schemas";
import type { Profile, Turn } from "@/lib/types";

export type UserClient = SupabaseClient<Database>;

export async function loadProfile(supabase: UserClient, userId: string): Promise<Profile> {
  const { data, error } = await supabase
    .from("profiles")
    .select("full_name, email, resume_file_name, resume_summary, suggestions")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error("Could not load your profile.");

  const resume = ResumeSummarySchema.safeParse(data?.resume_summary);
  const suggestions = z.array(TargetSchema).safeParse(data?.suggestions);
  return {
    fullName: data?.full_name ?? "",
    email: data?.email ?? "",
    resumeFileName: data?.resume_file_name ?? null,
    resume: data?.resume_summary && resume.success ? resume.data : null,
    suggestions: suggestions.success ? suggestions.data : [],
  };
}

/** A compact plain-text view of the resume for prompts. */
export function resumeContext(resume: Profile["resume"]): string {
  if (!resume) return "No resume provided.";
  return [
    resume.headline && `Headline: ${resume.headline}`,
    `Experience: ${resume.years_experience} years`,
    resume.skills.length > 0 && `Skills: ${resume.skills.join(", ")}`,
    resume.highlights.length > 0 && `Highlights:\n- ${resume.highlights.join("\n- ")}`,
    resume.education && `Education: ${resume.education}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function loadInterview(supabase: UserClient, userId: string, id: string) {
  const { data, error } = await supabase
    .from("interviews")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Could not load this interview.");
  if (!data) throw new Error("Interview not found.");
  return data;
}

export function toTurn(row: InterviewTurnRow): Turn {
  return {
    seq: row.seq,
    speaker: row.speaker,
    persona: row.persona,
    content: row.content,
    createdAt: row.created_at,
  };
}

export async function loadTurns(supabase: UserClient, interviewId: string): Promise<Turn[]> {
  const { data, error } = await supabase
    .from("interview_turns")
    .select("*")
    .eq("interview_id", interviewId)
    .order("seq", { ascending: true });
  if (error) throw new Error("Could not load the conversation.");
  return (data ?? []).map(toTurn);
}

/** The conversation as a labelled transcript for prompts. */
export function transcriptText(turns: Turn[]): string {
  return turns
    .map((t) =>
      t.speaker === "candidate"
        ? `CANDIDATE: ${t.content}`
        : `${PERSONAS[t.persona ?? "alex"].name.toUpperCase()} (${t.persona}): ${t.content}`,
    )
    .join("\n");
}
