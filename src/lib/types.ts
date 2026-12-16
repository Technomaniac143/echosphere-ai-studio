/**
 * Shapes returned by the server functions and used across the UI.
 */
import type { Difficulty, InterviewPlan, PersonaId } from "./personas";

export type TargetSuggestion = { company: string; role: string; reason: string };

export type ResumeSummary = {
  full_name: string;
  headline: string;
  years_experience: number;
  skills: string[];
  highlights: string[];
  education: string;
};

export type Profile = {
  fullName: string;
  email: string;
  resumeFileName: string | null;
  resume: ResumeSummary | null;
  suggestions: TargetSuggestion[];
};

export type InterviewStatus = "planned" | "in_progress" | "completed" | "abandoned";

export type Turn = {
  seq: number;
  speaker: "panel" | "candidate";
  persona: PersonaId | null;
  content: string;
  createdAt: string;
};

export type InterviewSummary = {
  id: string;
  company: string;
  role: string;
  difficulty: Difficulty;
  status: InterviewStatus;
  createdAt: string;
  overallScore: number | null;
};

export type InterviewDetail = InterviewSummary & {
  plan: InterviewPlan;
  questionCount: number;
  questionsAsked: number;
  turns: Turn[];
  hasReport: boolean;
};

export type PanelTurnResult = {
  turn: Turn;
  done: boolean;
  questionsAsked: number;
  questionCount: number;
};

export type PersonaScore = {
  persona: PersonaId;
  score: number;
  verdict: string;
  evidence: string[];
};

export type Report = {
  interviewId: string;
  company: string;
  role: string;
  difficulty: Difficulty;
  date: string;
  overallScore: number;
  recommendation: string;
  summary: string;
  personaScores: PersonaScore[];
  competencies: { name: string; score: number; note: string }[];
  disagreements: { topic: string; detail: string }[];
  strengths: string[];
  improvements: string[];
  tips: { title: string; detail: string }[];
  roadmap: { title: string; detail: string; timeframe: string }[];
  transcript: Turn[];
};

/** Live media the interview room may use. Every part is optional. */
export type RoomMedia = {
  /** Video avatars for the panel (Anam): one shared avatar, or one per panelist. */
  avatar: "shared" | "per-persona" | null;
  /** Candidate camera + microphone channel (Agora RTC). */
  rtc: { appId: string; channel: string; uid: number; token: string } | null;
  /** Server-side speech-to-text of the candidate's answers (Agora). */
  transcription: boolean;
};

export type AvatarSession = { sessionToken: string; maxSessionSeconds: number };

export type TranscriptionAgent = { agentId: string; botUid: number };
