/** Supabase storage bucket for candidate resumes (see the schema migration). */
export const RESUME_BUCKET = "resumes";
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

/** Candidate answers needed before an interview can be scored. */
export const MIN_ANSWERS_FOR_REPORT = 2;
