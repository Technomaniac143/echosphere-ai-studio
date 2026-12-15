/**
 * Database types for the EchoSphere schema (supabase/migrations).
 * Regenerate with `npx supabase gen types typescript --project-id <id>` after
 * schema changes, or update by hand to match the migration.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string };

export type ProfileRow = Timestamps & {
  id: string;
  full_name: string;
  email: string;
  resume_path: string | null;
  resume_file_name: string | null;
  resume_summary: Json | null;
  suggestions: Json;
  updated_at: string;
};

export type InterviewRow = Timestamps & {
  id: string;
  user_id: string;
  company: string;
  role: string;
  difficulty: "easy" | "medium" | "hard";
  plan: Json;
  question_count: number;
  status: "planned" | "in_progress" | "completed" | "abandoned";
  started_at: string | null;
  ended_at: string | null;
  updated_at: string;
};

export type InterviewTurnRow = Timestamps & {
  id: string;
  interview_id: string;
  user_id: string;
  seq: number;
  speaker: "panel" | "candidate";
  persona: "alex" | "maya" | "daniel" | "sophia" | "jordan" | null;
  content: string;
};

export type ReportRow = Timestamps & {
  interview_id: string;
  user_id: string;
  overall_score: number;
  recommendation: string;
  summary: string;
  persona_scores: Json;
  competencies: Json;
  disagreements: Json;
  strengths: Json;
  improvements: Json;
  tips: Json;
  roadmap: Json;
};

type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "id">;
      interviews: Table<InterviewRow, "user_id" | "company" | "role" | "plan">;
      interview_turns: Table<
        InterviewTurnRow,
        "interview_id" | "user_id" | "seq" | "speaker" | "content"
      >;
      reports: Table<
        ReportRow,
        "interview_id" | "user_id" | "overall_score" | "recommendation" | "summary"
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
