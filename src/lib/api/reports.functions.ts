import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getSupabaseAdmin } from "@/integrations/supabase/client.server";
import type { ReportRow } from "@/integrations/supabase/types";
import { MIN_ANSWERS_FOR_REPORT } from "@/lib/constants";
import { PERSONAS, PERSONA_IDS, type InterviewPlan } from "@/lib/personas";
import type { PersonaScore, Report, Turn } from "@/lib/types";
import {
  loadInterview,
  loadProfile,
  loadTurns,
  resumeContext,
  transcriptText,
  type UserClient,
} from "@/lib/server/data.server";
import { generateJson } from "@/lib/server/gemini.server";
import { aiList, aiScore, aiText as text } from "@/lib/schemas";

/** Persona scores further apart than this are reported as a panel disagreement. */
const DISAGREEMENT_GAP = 20;

const EvaluationSchema = z.object({
  summary: text(800),
  recommendation: z.enum(["Strong hire", "Hire", "Lean hire", "Lean no hire", "No hire"]),
  persona_scores: aiList(
    z.object({
      persona: z.enum(PERSONA_IDS),
      score: aiScore,
      verdict: text(300),
      evidence: aiList(text(400), 0, 4),
    }),
    1,
    5,
  ),
  competencies: aiList(z.object({ name: text(60), score: aiScore, note: text(300) }), 2, 6),
  disagreements: aiList(z.object({ topic: text(100), detail: text(400) }), 0, 4),
  strengths: aiList(text(300), 1, 5),
  improvements: aiList(text(300), 1, 5),
  tips: aiList(z.object({ title: text(100), detail: text(500) }), 3, 6),
  roadmap: aiList(z.object({ title: text(100), detail: text(400), timeframe: text(40) }), 3, 6),
});

const jsonArray = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

function toReport(
  row: ReportRow,
  interview: {
    company: string;
    role: string;
    difficulty: Report["difficulty"];
    created_at: string;
  },
  transcript: Turn[],
): Report {
  return {
    interviewId: row.interview_id,
    company: interview.company,
    role: interview.role,
    difficulty: interview.difficulty,
    date: interview.created_at,
    overallScore: row.overall_score,
    recommendation: row.recommendation,
    summary: row.summary,
    personaScores: jsonArray<PersonaScore>(row.persona_scores),
    competencies: jsonArray(row.competencies),
    disagreements: jsonArray(row.disagreements),
    strengths: jsonArray(row.strengths),
    improvements: jsonArray(row.improvements),
    tips: jsonArray(row.tips),
    roadmap: jsonArray(row.roadmap),
    transcript,
  };
}

async function evaluate(
  supabase: UserClient,
  userId: string,
  interview: Awaited<ReturnType<typeof loadInterview>>,
  turns: Turn[],
) {
  const plan = interview.plan as InterviewPlan;
  const profile = await loadProfile(supabase, userId);

  // Only judge what was actually answered: a question left open when the
  // interview ended, or a panelist who never got to speak, earns no score.
  const answered = turns
    .slice(0, -1)
    .filter((t, i) => t.speaker === "panel" && turns[i + 1]?.speaker === "candidate");
  const assessed = plan.panel.filter((p) => answered.some((t) => t.persona === p.persona));
  const assessedIds = assessed.map((p) => p.persona);
  const unheard = plan.panel
    .filter((p) => !assessedIds.includes(p.persona))
    .map((p) => PERSONAS[p.persona].name);
  const transcript = turns.at(-1)?.speaker === "panel" ? turns.slice(0, -1) : turns;

  const panel = assessed
    .map(
      (p) =>
        `- ${p.persona} (${PERSONAS[p.persona].name}, ${PERSONAS[p.persona].title}): ${p.focus}`,
    )
    .join("\n");

  const result = await generateJson(
    EvaluationSchema,
    `You are the evaluation panel for a mock interview for ${interview.role} at ${interview.company} (difficulty: ${interview.difficulty}).
Interview plan: ${plan.summary}
Focus areas: ${plan.focus_areas.join(", ")}
Panel:
${panel}

Candidate background:
${resumeContext(profile.resume)}

Full transcript:
${transcriptText(transcript)}
${unheard.length ? `\nThe interview ended before ${unheard.join(" and ")} asked anything answered. Do not score, quote or mention them as panelists, and do not penalize the candidate for topics that were never asked.\n` : ""}
Write every text field in the second person, speaking to the candidate ("you explained...", never their name or "she/he/they").
Evaluate strictly from the transcript. Never invent evidence; quote or closely paraphrase what the candidate actually said.
Calibrate to the bar of ${interview.company} for this role. Short or evasive answers score low.

Return JSON:
{
  "summary": string (3-4 sentences to the candidate, honest and specific),
  "recommendation": "Strong hire" | "Hire" | "Lean hire" | "Lean no hire" | "No hire",
  "persona_scores": [{ "persona": id, "score": 0-100, "verdict": string (one sentence in that persona's voice), "evidence": string[] (1-3 short quotes or paraphrases from the candidate's answers) }] — one entry for EACH of these personas: ${JSON.stringify(assessedIds)},
  "competencies": [{ "name": string, "score": 0-100, "note": string }] (3-5, based on the focus areas),
  "disagreements": [{ "topic": string, "detail": string }] (where panelists would genuinely judge the candidate differently; empty array if they agree),
  "strengths": string[] (2-4),
  "improvements": string[] (2-4, where points were lost and why),
  "tips": [{ "title": string, "detail": string }] (3-5 concrete, actionable tips for the next real interview at ${interview.company}, e.g. how to restructure a specific answer),
  "roadmap": [{ "title": string, "detail": string, "timeframe": string like "Week 1" }] (3-5 step practice plan)
}`,
    { temperature: 0.3 },
  );

  // Keep only panel personas, one entry each, and score the interview from the
  // plan's time weights instead of trusting a model-produced total.
  const weights = new Map(assessed.map((p) => [p.persona, p.weight]));
  const personaScores = result.persona_scores
    .filter(
      (p, i, all) => weights.has(p.persona) && all.findIndex((q) => q.persona === p.persona) === i,
    )
    .map((p) => ({ ...p, score: Math.round(p.score) }));
  const totalWeight = personaScores.reduce((sum, p) => sum + (weights.get(p.persona) ?? 0), 0);
  const overall = totalWeight
    ? Math.round(
        personaScores.reduce((sum, p) => sum + p.score * (weights.get(p.persona) ?? 0), 0) /
          totalWeight,
      )
    : 0;

  const disagreements = [...result.disagreements];
  const scores = personaScores.map((p) => p.score);
  if (scores.length > 1 && disagreements.length === 0) {
    const high = personaScores.reduce((a, b) => (b.score > a.score ? b : a));
    const low = personaScores.reduce((a, b) => (b.score < a.score ? b : a));
    if (high.score - low.score > DISAGREEMENT_GAP) {
      disagreements.push({
        topic: `${PERSONAS[high.persona].name} vs ${PERSONAS[low.persona].name}`,
        detail: `${PERSONAS[high.persona].name} scored you ${high.score} while ${PERSONAS[low.persona].name} scored ${low.score}: your strength in one area did not carry over to the other.`,
      });
    }
  }

  return {
    interview_id: interview.id,
    user_id: userId,
    overall_score: overall,
    recommendation: result.recommendation,
    summary: result.summary,
    persona_scores: personaScores,
    competencies: result.competencies.map((c) => ({ ...c, score: Math.round(c.score) })),
    disagreements,
    strengths: result.strengths,
    improvements: result.improvements,
    tips: result.tips,
    roadmap: result.roadmap,
  };
}

const IdInput = z.object({ interviewId: z.string().uuid() });

/** Returns the report for an interview, generating it the first time. */
export const getReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => IdInput.parse(input))
  .handler(async ({ data, context }): Promise<Report> => {
    const { supabase, userId } = context;
    const interview = await loadInterview(supabase, userId, data.interviewId);
    const turns = await loadTurns(supabase, interview.id);

    const { data: existing } = await supabase
      .from("reports")
      .select("*")
      .eq("interview_id", interview.id)
      .maybeSingle();
    if (existing) return toReport(existing, interview, turns);

    if (interview.status !== "completed") {
      throw new Error(
        interview.status === "abandoned"
          ? "This interview ended before enough answers were given to produce a report."
          : "Finish the interview to see your report.",
      );
    }
    const answers = turns.filter((t) => t.speaker === "candidate").length;
    if (answers < MIN_ANSWERS_FOR_REPORT) {
      throw new Error("Answer at least two questions to get a report.");
    }

    const row = await evaluate(supabase, userId, interview, turns);
    // Reports are written with the service role so candidates cannot edit scores.
    const { data: saved, error } = await getSupabaseAdmin()
      .from("reports")
      .upsert(row, { onConflict: "interview_id", ignoreDuplicates: true })
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Could not save the report.");

    const final =
      saved ??
      (await supabase.from("reports").select("*").eq("interview_id", interview.id).single()).data;
    if (!final) throw new Error("Could not save the report.");
    return toReport(final, interview, turns);
  });
