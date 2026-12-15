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
