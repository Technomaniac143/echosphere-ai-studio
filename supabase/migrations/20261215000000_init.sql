-- EchoSphere schema (baseline).
-- Candidate -> profile (+ resume) -> interviews -> turns -> report.
-- Every table is owned by one user and protected by row-level security.
-- Safe to run more than once.

-- Remove tables from the pre-launch prototype if a setup attempt left any behind.
DROP TABLE IF EXISTS public.interview_patterns, public.organization_members,
  public.organizations, public.monitoring_events, public.interview_messages,
  public.roadmap_progress, public.interview_threads, public.candidate_profiles CASCADE;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profiles: one row per user, created automatically on sign-up.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id               uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name        text NOT NULL DEFAULT '',
  email            text NOT NULL DEFAULT '',
  resume_path      text,
  resume_file_name text,
  -- Structured summary Gemini extracts from the resume.
  resume_summary   jsonb,
  -- Suggested { company, role, reason } targets derived from the resume.
  suggestions      jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Interviews: one mock interview, configured from company + role.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.interviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  company        text NOT NULL CHECK (char_length(company) BETWEEN 1 AND 120),
  role           text NOT NULL CHECK (char_length(role) BETWEEN 1 AND 120),
  difficulty     text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  -- AI interview plan: { summary, focus_areas[], panel[{ persona, focus, weight }] }
  plan           jsonb NOT NULL,
  question_count integer NOT NULL DEFAULT 8 CHECK (question_count BETWEEN 3 AND 20),
  status         text NOT NULL DEFAULT 'planned'
                 CHECK (status IN ('planned', 'in_progress', 'completed', 'abandoned')),
  started_at     timestamptz,
  ended_at       timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS interviews_user_created_idx
  ON public.interviews (user_id, created_at DESC);

ALTER TABLE public.interviews ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interviews TO authenticated;
GRANT ALL ON public.interviews TO service_role;

DROP POLICY IF EXISTS "Users manage own interviews" ON public.interviews;
CREATE POLICY "Users manage own interviews" ON public.interviews
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS interviews_updated_at ON public.interviews;
CREATE TRIGGER interviews_updated_at BEFORE UPDATE ON public.interviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Interview turns: the ordered conversation (panel questions + answers).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.interview_turns (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id uuid NOT NULL REFERENCES public.interviews (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  seq          integer NOT NULL,
  speaker      text NOT NULL CHECK (speaker IN ('panel', 'candidate')),
  -- Which persona spoke (null for the candidate).
  persona      text CHECK (persona IN ('alex', 'maya', 'daniel', 'sophia', 'jordan')),
  content      text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 8000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (interview_id, seq)
);

ALTER TABLE public.interview_turns ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.interview_turns TO authenticated;
GRANT ALL ON public.interview_turns TO service_role;

DROP POLICY IF EXISTS "Users read own turns" ON public.interview_turns;
CREATE POLICY "Users read own turns" ON public.interview_turns
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users add turns to own interviews" ON public.interview_turns;
CREATE POLICY "Users add turns to own interviews" ON public.interview_turns
  FOR INSERT TO authenticated WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.interviews i
      WHERE i.id = interview_id AND i.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- Reports: the evaluation produced when an interview ends.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
  interview_id   uuid PRIMARY KEY REFERENCES public.interviews (id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  overall_score  integer NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
  recommendation text NOT NULL,
  summary        text NOT NULL,
  -- [{ persona, score, verdict, evidence[] }]
  persona_scores jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- [{ name, score, note }]
  competencies   jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- [{ topic, detail }] where the panel's views diverged
  disagreements  jsonb NOT NULL DEFAULT '[]'::jsonb,
  strengths      jsonb NOT NULL DEFAULT '[]'::jsonb,
  improvements   jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- [{ title, detail }] concrete post-interview tips
  tips           jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- [{ title, detail, timeframe }] practice plan
  roadmap        jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_user_created_idx
  ON public.reports (user_id, created_at DESC);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.reports TO authenticated;
GRANT ALL ON public.reports TO service_role;

DROP POLICY IF EXISTS "Users read own reports" ON public.reports;
CREATE POLICY "Users read own reports" ON public.reports
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Resume storage: private bucket, one folder per user (<user id>/<file>).
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('resumes', 'resumes', false, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = 5242880, allowed_mime_types = ARRAY['application/pdf'];

DROP POLICY IF EXISTS "Users upload own resume" ON storage.objects;
CREATE POLICY "Users upload own resume" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Users read own resume" ON storage.objects;
CREATE POLICY "Users read own resume" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Users replace own resume" ON storage.objects;
CREATE POLICY "Users replace own resume" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Users delete own resume" ON storage.objects;
CREATE POLICY "Users delete own resume" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);
