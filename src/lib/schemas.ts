/** Validation schemas shared by server functions and server-only helpers. */
import { z } from "zod";

/*
 * Model output is checked for shape, but a sentence that runs a little long or
 * one list item too many should never fail a request: trim instead of reject.
 */

/** Non-empty text, clipped to `max` characters on a word boundary. */
export const aiText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .transform((s) => {
      if (s.length <= max) return s;
      const cut = s.slice(0, max - 1);
      const space = cut.lastIndexOf(" ");
      return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
    });

/** Optional text: missing or blank becomes "". */
export const aiOptionalText = (max: number) =>
  z
    .union([aiText(max), z.literal("")])
    .catch("")
    .default("");

/** An array of at least `min` items, keeping the first `max`. */
export const aiList = <T extends z.ZodTypeAny>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .transform((items) => items.slice(0, max));

/** A 0–100 score, rounded and clamped. */
export const aiScore = z.number().transform((n) => Math.round(Math.min(100, Math.max(0, n))));

export const TargetSchema = z.object({
  company: aiText(120),
  role: aiText(120),
  reason: aiOptionalText(400),
});

export const ResumeSummarySchema = z.object({
  full_name: aiOptionalText(120),
  headline: aiOptionalText(200),
  years_experience: z
    .number()
    .transform((n) => Math.min(60, Math.max(0, n)))
    .catch(0)
    .default(0),
  skills: aiList(aiText(60), 0, 30).catch([]).default([]),
  highlights: aiList(aiText(300), 0, 8).catch([]).default([]),
  education: aiOptionalText(300),
});
