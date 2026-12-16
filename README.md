# EchoSphere

> _Every answer shapes the next question._

EchoSphere runs realistic mock interviews with a coordinated AI panel. A candidate
picks a target (or lets their resume suggest one), a panel of specialised
interviewers questions them in one continuous conversation, and they leave with
an evidence-backed report and a practice plan.

## The candidate journey

```mermaid
flowchart LR
    A[Sign up] --> B{Resume?}
    B -->|Upload PDF| C[AI suggests<br/>company + role]
    B -->|Skip| D[Type company + role]
    C --> E[AI drafts the<br/>interview plan]
    D --> E
    E --> F[Live interview<br/>with the panel]
    F --> G[Report: scores,<br/>evidence, tips]
    G --> H[Practice roadmap]
    H -->|Practice again| B
```

1. **Target** — upload a resume for three tailored company/role suggestions, or enter any company and role, and pick a difficulty.
2. **Plan** — Gemini chooses the panel members that match how that company interviews for that role, their focus and their share of the time.
3. **Interview** — a server-side _panel director_ decides, turn by turn, which persona speaks next: it follows up on vague answers and hands off to the persona whose area is least covered. A video avatar speaks each question while the candidate sees their own camera in the corner. Answers can be spoken or typed.
4. **Report** — each panelist scores the candidate from their own angle with quoted evidence. The overall score is the time-weighted average, computed on the server. Panel disagreements, strengths, lost points, concrete tips and a practice roadmap follow.

## The panel

| Persona | Role | Evaluates |
| --- | --- | --- |
| Alex | Technical Interviewer | Technical depth, system design, trade-offs |
| Maya | Product Manager | Product sense, user empathy, prioritisation |
| Daniel | Hiring Manager | Ownership, motivation, role fit |
| Sophia | Behavioral Interviewer | Past behaviour, collaboration, conflict (STAR) |
| Jordan | Customer / Role-play | Ambiguity and stakeholders, in character |

Personas are defined once in [`src/lib/personas.ts`](src/lib/personas.ts) and shared by the UI and the prompts.

## Architecture

- **App**: [TanStack Start](https://tanstack.com/start) (React 19, file-based routing, server functions), Tailwind CSS 4, shadcn/ui primitives.
- **Data & auth**: Supabase (Postgres with row-level security, email/password auth, private storage for resumes).
- **AI**: Google Gemini via REST, JSON output validated with zod, with automatic model fallback.
- **Video avatar**: [Anam](https://anam.ai/docs). The avatar only renders and speaks: sessions run with `llmId: "CUSTOMER_CLIENT_V1"` (Anam's LLM off) and the browser calls `talk()` with the panel director's exact text. Session tokens are minted on the server.
- **Live room**: [Agora](https://docs.agora.io) RTC carries the candidate's camera and microphone; Agora Real-Time STT transcribes answers in any browser. RTC tokens are signed on the server with the App Certificate.
- **Voice fallback**: the browser's Web Speech API — speech synthesis for the panel (a distinct voice per persona) and speech recognition for answers (Chrome and Edge). Used whenever Anam or Agora is not configured or fails. Typing always works.
- **Hosting**: one Node service on Render serves the pages and the server functions.

### The interview room

```mermaid
flowchart LR
    subgraph Browser
        R[Interview room]
        V[Avatar video]
        S[Self-view + mic]
    end
    subgraph Server functions
        P[panelTurn<br/>Gemini director]
        A[createAvatarSession]
        M[getRoomMedia<br/>start/stopAnswerTranscription]
    end
    R -->|answer| P -->|persona + text| R
    R --> A -->|session token| R
    R -->|talk text| Anam[(Anam)] -->|WebRTC video + voice| V
    R --> M -->|RTC token| R
    S -->|camera + mic| Agora[(Agora RTC)]
    M -->|REST: start STT| Agora
    Agora -->|captions| R
```

- **Who speaks** is decided only by `panelTurn`. The room passes its text to the avatar, or to the browser voice if no avatar can play.
- **Avatar mode**: by default one shared avatar hosts the whole panel in a single session, and the active panelist is shown by name, role and tile highlight. Anam can't change a session's face or voice mid-session, so the voice stays the same. `ANAM_AVATAR_MODE=per-persona` gives each panelist their own stock face and voice (see `ANAM_CAST` in `src/lib/server/anam.server.ts`); each handoff then closes one session and opens the next, so it suits a paid plan.
- **Session length**: Anam's Free plan ends a session after 3 minutes, so the room opens a fresh session between turns before the cap. On a paid plan, raise `ANAM_SESSION_SECONDS`.
- **Microphone**: the candidate's mic is published muted and only goes live during their answer, so speech-to-text never hears the panel.
- **Fallbacks**: if a token request or connection fails, the room drops back to the orb and browser speech for that turn (after two failed connections, for the rest of the interview). Camera or microphone refusal shows on the self-view tile, and typing still works.

```
src/
  routes/                  pages (file-based routing)
    index.tsx              landing page
    auth.tsx               sign in / sign up
    _authenticated/        signed-in pages: dashboard, start, interview, report
  components/              brand UI (brand.tsx), start-flow pieces, shadcn/ui primitives
  lib/
    api/                   server functions called from the UI (*.functions.ts)
    server/                server-only code: Gemini, Anam and Agora clients, data access
    media/                 browser-side live media: avatar stage, Agora room, STT captions
    personas.ts            the interview panel
    speech.ts              browser voice in/out
    types.ts               shapes shared by server and UI
  integrations/supabase/   Supabase clients, auth middleware, database types
supabase/migrations/       database schema
```

### Data model

| Table | Purpose |
| --- | --- |
| `profiles` | One per user, created on sign-up. Resume summary and suggested targets. |
| `interviews` | Company, role, difficulty, the AI plan and status. |
| `interview_turns` | The ordered conversation: which persona asked what, and each answer. |
| `reports` | Scores, evidence, disagreements, tips and roadmap. Written only by the server. |

Every table is owned by one user and protected by row-level security. Server
functions act as the signed-in user, so the same rules apply to them; only
reports are written with the service role so candidates cannot edit their scores.

## Local development

Requirements: Node 22.12+ and a Supabase project.

```bash
npm install
cp .env.example .env      # then fill in the values
npm run dev
```

### Database

Run [`supabase/migrations/20261215000000_init.sql`](supabase/migrations/20261215000000_init.sql)
in the Supabase SQL Editor (or `supabase db push`). It is safe to run more than once.

In **Authentication → Sign In / Providers → Email**, either turn off _Confirm email_
or configure an email provider so confirmation links are delivered.

### Environment variables

| Name | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | build + browser | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | build + browser | Supabase publishable (anon) key |
| `SUPABASE_URL` | server | Same URL, read at runtime |
| `SUPABASE_PUBLISHABLE_KEY` | server | Same key, read at runtime |
| `SUPABASE_SERVICE_ROLE_KEY` | server, secret | Writes reports |
| `GEMINI_API_KEY` | server, secret | Gemini API key |
| `GEMINI_MODEL` | server, optional | Overrides the default model |
| `ANAM_API_KEY` | server, secret, optional | Anam API key for the video avatar |
| `ANAM_AVATAR_MODE` | server, optional | `shared` (default) or `per-persona` |
| `ANAM_SESSION_SECONDS` | server, optional | Avatar session length cap, default 180 (Anam Free plan) |
| `AGORA_APP_ID` | server, optional | Agora project App ID (sent to the browser with each RTC token) |
| `AGORA_APP_CERTIFICATE` | server, secret, optional | Signs RTC tokens |
| `AGORA_CUSTOMER_ID` | server, secret, optional | Agora RESTful API, for Real-Time STT |
| `AGORA_CUSTOMER_SECRET` | server, secret, optional | Agora RESTful API, for Real-Time STT |
| `AGORA_STT_ENABLED` | server, optional | `false` turns off Agora speech-to-text |

The live-media variables are optional: without them the interview runs with the
animated orb, browser speech and typed answers. Agora Real-Time STT must be
switched on for the project in Agora Console (RTC Services → Real-Time
Speech-to-Text). It includes 300 free minutes, then costs US$16.99 per 1,000 minutes.

### Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build into `.output/` |
| `npm start` | Runs the production build |
| `npm run lint` | ESLint + Prettier checks |
| `npm test` | Unit tests (token minting, STT captions, avatar stage) with mocked services |
| `npm run format` | Formats the code |

## Deploying to Render

The repo includes a [`render.yaml`](render.yaml) blueprint.

1. In Render, choose **New → Blueprint** and select this repository.
2. Fill in the environment variables listed above.
3. Deploy. Render builds with `npm ci && npm run build` and starts with `npm start`.

The `VITE_` values are baked into the browser bundle at build time, so redeploy after changing them.
