import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EchoOrb,
  ErrorNote,
  Eyebrow,
  SiteHeader,
  outlineButton,
  pageBackground,
  panel,
  violetButton,
} from "@/components/brand";
import { ResumeUpload } from "@/components/start/resume-upload";
import { DIFFICULTIES, PERSONAS, type Difficulty, type InterviewPlan } from "@/lib/personas";
import { createInterview, draftPlan } from "@/lib/api/interviews.functions";
import { getProfile } from "@/lib/api/profile.functions";
import type { Profile } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/start")({
  head: () => ({ meta: [{ title: "New interview — EchoSphere" }] }),
  component: StartPage,
});

const STEPS = ["Your target", "Your panel", "Confirm"];

const DIFFICULTY_COPY: Record<Difficulty, string> = {
  easy: "6 questions · warm-up",
  medium: "8 questions · realistic",
  hard: "10 questions · bar-raiser",
};

type Target = { company: string; role: string; difficulty: Difficulty };

function StartPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchProfile = useServerFn(getProfile);
  const draft = useServerFn(draftPlan);
  const create = useServerFn(createInterview);

  const profile = useQuery({ queryKey: ["profile"], queryFn: () => fetchProfile() });
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState<Target>({ company: "", role: "", difficulty: "medium" });
  const [plan, setPlan] = useState<InterviewPlan | null>(null);

  const planning = useMutation({
    mutationFn: (t: Target) => draft({ data: t }),
    onSuccess: (result) => {
      setPlan(result);
      setStep(1);
    },
  });

  const creating = useMutation({
    mutationFn: () => create({ data: { ...target, plan: plan! } }),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: ["interviews"] });
      await navigate({ to: "/interview/$interviewId", params: { interviewId: id } });
    },
  });

  function onResumeAnalyzed(next: Profile) {
    queryClient.setQueryData(["profile"], next);
    const first = next.suggestions[0];
    if (first && !target.company && !target.role) {
      setTarget((t) => ({ ...t, company: first.company, role: first.role }));
    }
  }

  function submitTarget(e: FormEvent) {
    e.preventDefault();
    planning.mutate({
      company: target.company.trim(),
      role: target.role.trim(),
      difficulty: target.difficulty,
    });
  }

  const insight =
    step === 0
      ? "Share your resume and I’ll suggest roles that fit, or tell me exactly where you’re interviewing."
      : step === 1
        ? "I’ve picked the panel that best matches how this company interviews for the role."
        : "Find a quiet spot. You can answer by voice or by typing, and pause any time.";

  return (
    <main className={pageBackground}>
      <SiteHeader />
      <nav aria-label="Progress" className="border-b border-foreground/15 bg-white px-5 py-6">
        <ol className="mx-auto flex max-w-6xl gap-1 overflow-x-auto">
          {STEPS.map((label, i) => (
            <li
              key={label}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "flex min-w-40 flex-1 items-center gap-3 border-b-2 pb-3",
                i === step
                  ? "border-brand text-foreground"
                  : i < step
                    ? "border-success text-muted-foreground"
                    : "border-foreground/10 text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center border font-mono text-xs",
                  i === step && "border-brand bg-brand text-white",
                  i < step && "border-success bg-success text-white",
                )}
              >
                {i < step ? <Check className="size-3" /> : i + 1}
              </span>
              <span className="text-xs font-semibold">{label}</span>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 lg:grid-cols-[1fr_310px]">
        <section>
          <Eyebrow>
            New mock interview · Step {step + 1} of {STEPS.length}
          </Eyebrow>

          {step === 0 && (
            <form onSubmit={submitTarget}>
              <h1 className="max-w-3xl text-4xl font-semibold tracking-tight md:text-6xl">
                Where do you want to <span className="text-brand">interview?</span>
              </h1>

              <div className="mt-9 grid gap-6 md:grid-cols-2">
                <div className={cn(panel, "p-6")}>
                  <h2 className="font-semibold">Get suggestions from your resume</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    We’ll suggest companies and roles that fit your experience.
                  </p>
                  <div className="mt-5">
                    {profile.isPending ? (
                      <Loader2 className="size-5 animate-spin text-brand" />
                    ) : (
                      <ResumeUpload
                        currentFileName={profile.data?.resumeFileName ?? null}
                        onAnalyzed={onResumeAnalyzed}
                      />
                    )}
                  </div>
                  {(profile.data?.suggestions.length ?? 0) > 0 && (
                    <div className="mt-5 space-y-2">
                      {profile.data!.suggestions.map((s) => {
                        const selected = s.company === target.company && s.role === target.role;
                        return (
                          <button
                            type="button"
                            key={`${s.company}-${s.role}`}
                            onClick={() =>
                              setTarget((t) => ({ ...t, company: s.company, role: s.role }))
                            }
                            className={cn(
                              "w-full border p-4 text-left transition",
                              selected
                                ? "border-brand bg-brand text-white shadow-[5px_5px_0_#f2dc47]"
                                : "border-foreground/15 bg-white hover:border-brand",
                            )}
                          >
                            <span className="flex items-center justify-between font-semibold">
                              {s.role} · {s.company}
                              {selected && <Check className="size-4" />}
                            </span>
                            <span
                              className={cn(
                                "mt-1 block text-xs",
                                selected ? "text-white/80" : "text-muted-foreground",
                              )}
                            >
                              {s.reason}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className={cn(panel, "p-6")}>
                  <h2 className="font-semibold">Or tell us your target</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Any company and role. Your choice shapes every question.
                  </p>
                  <div className="mt-5 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="company">Company</Label>
                      <Input
                        id="company"
                        value={target.company}
                        onChange={(e) => setTarget((t) => ({ ...t, company: e.target.value }))}
                        placeholder="e.g. Stripe"
                        maxLength={120}
                        required
                        className="h-12 rounded-none border-foreground/20"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="role">Role</Label>
                      <Input
                        id="role"
                        value={target.role}
                        onChange={(e) => setTarget((t) => ({ ...t, role: e.target.value }))}
                        placeholder="e.g. Backend Engineer"
                        maxLength={120}
                        required
                        className="h-12 rounded-none border-foreground/20"
                      />
                    </div>
                    <fieldset>
                      <legend className="text-sm font-medium">Difficulty</legend>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {DIFFICULTIES.map((d) => (
                          <button
                            type="button"
                            key={d}
                            aria-pressed={target.difficulty === d}
                            onClick={() => setTarget((t) => ({ ...t, difficulty: d }))}
                            className={cn(
                              "border p-3 text-left",
                              target.difficulty === d
                                ? "border-brand bg-brand text-white"
                                : "border-foreground/15 bg-white hover:border-brand",
                            )}
                          >
                            <span className="block text-sm font-semibold capitalize">{d}</span>
                            <span
                              className={cn(
                                "text-[10px]",
                                target.difficulty === d ? "text-white/75" : "text-muted-foreground",
                              )}
                            >
                              {DIFFICULTY_COPY[d]}
                            </span>
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                </div>
              </div>

              {planning.isError && (
                <div className="mt-6">
                  <ErrorNote>{errorMessage(planning.error)}</ErrorNote>
                </div>
              )}
              <div className="mt-10 flex justify-end">
                <Button
                  type="submit"
                  disabled={planning.isPending || !target.company.trim() || !target.role.trim()}
                  className={violetButton}
                >
                  {planning.isPending ? (
                    <>
                      <Loader2 className="animate-spin" /> Building your panel…
                    </>
                  ) : (
                    <>
                      Build my interview <ArrowRight />
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}

          {step === 1 && plan && (
            <>
              <h1 className="text-4xl font-semibold tracking-tight md:text-6xl">
                Your <span className="text-brand">interview plan.</span>
              </h1>
              <p className="mt-4 max-w-2xl text-muted-foreground">{plan.summary}</p>

              <div className="mt-9 grid gap-5 md:grid-cols-2">
                <div className={cn(panel, "p-6")}>
                  <h2 className="font-semibold">Your panel</h2>
                  <ul className="mt-5 space-y-4">
                    {plan.panel.map((member) => {
                      const p = PERSONAS[member.persona];
                      return (
                        <li
                          key={p.id}
                          className="flex gap-3 border-b border-foreground/10 pb-4 last:border-0"
                        >
                          <span className="grid size-9 shrink-0 place-items-center bg-foreground font-mono text-white">
                            {p.initial}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="flex justify-between text-sm font-semibold">
                              <span>
                                {p.name} · <span className="font-normal">{p.title}</span>
                              </span>
                              <span className="text-brand">{member.weight}%</span>
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">{member.focus}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className={cn(panel, "p-6")}>
                  <h2 className="font-semibold">What they’ll probe</h2>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {plan.focus_areas.map((area) => (
                      <span
                        key={area}
                        className="border border-foreground/15 bg-muted px-3 py-2 text-xs"
                      >
                        {area}
                      </span>
                    ))}
                  </div>
                  <h2 className="mt-7 font-semibold">Time split</h2>
                  <div className="mt-4 space-y-3">
                    {plan.panel.map((member) => (
                      <div key={member.persona}>
                        <div className="flex justify-between text-xs">
                          <span>{PERSONAS[member.persona].title}</span>
                          <b>{member.weight}%</b>
                        </div>
                        <div className="mt-1 h-2 bg-muted">
                          <div className="h-full bg-brand" style={{ width: `${member.weight}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {planning.isError && (
                <div className="mt-6">
                  <ErrorNote>{errorMessage(planning.error)}</ErrorNote>
                </div>
              )}
              <div className="mt-10 flex flex-wrap justify-between gap-3">
                <Button variant="outline" className={outlineButton} onClick={() => setStep(0)}>
                  <ArrowLeft /> Back
                </Button>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    className={outlineButton}
                    disabled={planning.isPending}
                    onClick={() => planning.mutate(target)}
                  >
                    <RefreshCw className={cn(planning.isPending && "animate-spin")} /> Regenerate
                  </Button>
                  <Button className={violetButton} onClick={() => setStep(2)}>
                    Looks good <ArrowRight />
                  </Button>
                </div>
              </div>
            </>
          )}

          {step === 2 && plan && (
            <>
              <h1 className="text-4xl font-semibold tracking-tight md:text-6xl">
                Ready when <span className="text-brand">you are.</span>
              </h1>
              <dl className={cn(panel, "mt-9 divide-y divide-foreground/10")}>
                {[
                  ["Company", target.company],
                  ["Role", target.role],
                  ["Difficulty", `${target.difficulty} · ${DIFFICULTY_COPY[target.difficulty]}`],
                  ["Panel", plan.panel.map((m) => PERSONAS[m.persona].name).join(", ")],
                ].map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[130px_1fr] items-center p-5">
                    <dt className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      {label}
                    </dt>
                    <dd className="font-semibold first-letter:uppercase">{value}</dd>
                  </div>
                ))}
              </dl>
              <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
                <li>• Your panel speaks each question aloud. Answer by voice or by typing.</li>
                <li>• Take your time. Each answer shapes the next question.</li>
                <li>• Your report with scores, evidence and tips is ready when you finish.</li>
              </ul>

              {creating.isError && (
                <div className="mt-6">
                  <ErrorNote>{errorMessage(creating.error)}</ErrorNote>
                </div>
              )}
              <div className="mt-10 flex justify-between">
                <Button variant="outline" className={outlineButton} onClick={() => setStep(1)}>
                  <ArrowLeft /> Back
                </Button>
                <Button
                  className={violetButton}
                  disabled={creating.isPending}
                  onClick={() => creating.mutate()}
                >
                  {creating.isPending && <Loader2 className="animate-spin" />}
                  Enter interview room <ArrowRight />
                </Button>
              </div>
            </>
          )}
        </section>

        <aside>
          <div className={cn(panel, "sticky top-24 p-6")}>
            <EchoOrb small mode="speaking" />
            <p className="mt-6 font-mono text-[10px] uppercase tracking-widest text-brand">
              Echo insight
            </p>
            <p className="mt-3 text-lg leading-7">{insight}</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
