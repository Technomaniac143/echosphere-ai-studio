/**
 * The EchoSphere interview panel. Shared by the UI and the server so a
 * persona's name, remit and evaluation lens are defined in one place.
 */
export const PERSONA_IDS = ["alex", "maya", "daniel", "sophia", "jordan"] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

export type Persona = {
  id: PersonaId;
  name: string;
  title: string;
  initial: string;
  /** What this persona probes for. Used in prompts and shown in the plan. */
  focus: string;
  /** How the persona sounds. Used for question generation and voice. */
  style: string;
  /** Speech-synthesis tuning so each persona sounds distinct. */
  voice: { pitch: number; rate: number; prefer: "female" | "male" };
};

export const PERSONAS: Record<PersonaId, Persona> = {
  alex: {
    id: "alex",
    name: "Alex",
    title: "Technical Interviewer",
    initial: "A",
    focus: "technical depth, system design, problem solving and engineering trade-offs",
    style: "precise and curious; follows a technical decision down to its consequences",
    voice: { pitch: 0.95, rate: 1.02, prefer: "male" },
  },
  maya: {
    id: "maya",
    name: "Maya",
    title: "Product Manager",
    initial: "M",
    focus: "product sense, user empathy, prioritisation and measuring impact",
    style: "warm and pragmatic; always brings the conversation back to the user",
    voice: { pitch: 1.1, rate: 1.0, prefer: "female" },
  },
  daniel: {
    id: "daniel",
    name: "Daniel",
    title: "Hiring Manager",
    initial: "D",
    focus: "ownership, motivation, role fit, leadership and career direction",
    style: "direct and calm; asks why and what you would do differently",
    voice: { pitch: 0.85, rate: 0.97, prefer: "male" },
  },
  sophia: {
    id: "sophia",
    name: "Sophia",
    title: "Behavioral Interviewer",
    initial: "S",
    focus: "past behaviour, collaboration, conflict, setbacks and learning (STAR answers)",
    style: "encouraging but probing; asks for specific situations and outcomes",
    voice: { pitch: 1.2, rate: 1.0, prefer: "female" },
  },
  jordan: {
    id: "jordan",
    name: "Jordan",
    title: "Customer / Role-play",
    initial: "J",
    focus: "handling ambiguity, stakeholders and pressure through live role-play scenarios",
    style: "plays a realistic stakeholder or customer, stays in character during the scenario",
    voice: { pitch: 1.0, rate: 1.06, prefer: "male" },
  },
};

export const PERSONA_LIST: Persona[] = PERSONA_IDS.map((id) => PERSONAS[id]);

export function isPersonaId(value: unknown): value is PersonaId {
  return typeof value === "string" && (PERSONA_IDS as readonly string[]).includes(value);
}

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** The AI-generated interview plan stored on each interview. */
export type InterviewPlan = {
  summary: string;
  focus_areas: string[];
  panel: { persona: PersonaId; focus: string; weight: number }[];
};
