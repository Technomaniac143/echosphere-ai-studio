import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_RESUME_BYTES, RESUME_BUCKET } from "@/lib/constants";
import type { Profile } from "@/lib/types";
import { ResumeSummarySchema, TargetSchema, aiList } from "@/lib/schemas";
import { loadProfile } from "@/lib/server/data.server";
import { generateJson } from "@/lib/server/gemini.server";

const ResumeAnalysisSchema = ResumeSummarySchema.extend({
  suggestions: aiList(TargetSchema, 1, 3),
});

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }): Promise<Profile> => loadProfile(context.supabase, context.userId));

/**
 * Reads an uploaded resume PDF with Gemini, stores a structured summary on the
 * profile and suggests company + role targets that fit the candidate.
 */
export const analyzeResume = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        path: z.string().min(1).max(300),
        fileName: z.string().min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<Profile> => {
    const { supabase, userId } = context;
    if (!data.path.startsWith(`${userId}/`)) {
      throw new Error("That resume does not belong to your account.");
    }

    const { data: file, error } = await supabase.storage.from(RESUME_BUCKET).download(data.path);
    if (error || !file)
      throw new Error("Could not read the uploaded resume. Please upload it again.");
    if (file.size > MAX_RESUME_BYTES) throw new Error("Resumes must be 5 MB or smaller.");

    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const { suggestions, ...summary } = await generateJson(
      ResumeAnalysisSchema,
      [
        { inline_data: { mime_type: "application/pdf", data: base64 } },
        {
          text: `You are a career coach preparing a candidate for mock interviews.
Read the attached resume and return JSON with exactly these keys:
{
  "full_name": string,
  "headline": string (one line, e.g. "Backend engineer, 3 years, payments"),
  "years_experience": number,
  "skills": string[] (most relevant first, max 15),
  "highlights": string[] (3-5 concrete achievements or projects, one sentence each),
  "education": string,
  "suggestions": [{ "company": string, "role": string, "reason": string }]
}
"suggestions" has exactly 3 realistic interview targets that fit this resume:
one ambitious, one strong match, one safer option, at real well-known companies.
"reason" is one sentence addressed to the candidate, e.g. "Your payments work fits...".
If the file is not a resume, return empty values and 3 generic entry-level suggestions.`,
        },
      ],
      { temperature: 0.4 },
    );

    const { data: current } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();

    const { error: saveError } = await supabase
      .from("profiles")
      .update({
        resume_path: data.path,
        resume_file_name: data.fileName,
        resume_summary: summary,
        suggestions,
        ...(current?.full_name ? {} : { full_name: summary.full_name }),
      })
      .eq("id", userId);
    if (saveError) throw new Error("Could not save your resume analysis.");

    return loadProfile(supabase, userId);
  });
