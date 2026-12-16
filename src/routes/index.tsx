import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Headphones,
  Mic,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  EchoOrb,
  Eyebrow,
  PersonaTile,
  SiteHeader,
  outlineButton,
  violetButton,
} from "@/components/brand";
import { HeroPanelAnimation } from "@/components/hero-animation";
import { PERSONA_LIST } from "@/lib/personas";
import { cn } from "@/lib/utils";

const TITLE = "EchoSphere — Adaptive AI Interviews";
const DESCRIPTION =
  "Where every answer shapes the next question: adaptive mock interviews with a coordinated AI panel.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
    ],
  }),
  component: LandingPage,
});

const FEATURES: [string, string, string, LucideIcon][] = [
  [
    "01",
    "Adaptive voice interviews",
    "Questions evolve with every answer—not from a fixed script.",
    Mic,
  ],
  [
    "02",
    "A coordinated AI panel",
    "Distinct perspectives hand off in one continuous conversation.",
    Headphones,
  ],
  [
    "03",
    "Evidence-backed feedback",
    "Every score links to transcript evidence and practical next steps.",
    BarChart3,
  ],
];

function LandingPage() {
  const [orgNotice, setOrgNotice] = useState(false);

  return (
    <main className="min-h-screen overflow-hidden bg-[#f7f4fb] text-foreground">
      <SiteHeader />
      <section className="relative grid min-h-[680px] border-b border-foreground/15 lg:grid-cols-[1.08fr_.92fr]">
        <div className="relative flex flex-col justify-center px-6 py-20 md:px-12 lg:px-[7vw]">
          <div className="absolute left-[3vw] top-14 h-28 w-px bg-foreground/10" />
          <Eyebrow>Adaptive intelligence, in conversation</Eyebrow>
          <h1 className="max-w-3xl text-[clamp(3.2rem,7vw,7.6rem)] font-semibold leading-[.87] tracking-[-.07em]">
            Every answer
            <br />
            <span className="text-brand">shapes the</span>
            <br />
            next question.
          </h1>
          <p className="mt-8 max-w-xl text-base leading-7 text-muted-foreground md:text-lg">
            Voice-first interviews led by a coordinated AI panel. Adaptive questioning, real-time
            context, and evidence-backed feedback—built around how you think.
          </p>
          <div className="mt-9 flex flex-wrap gap-4">
            <Link to="/auth">
              <Button size="lg" className={violetButton}>
                Are you a Candidate? <ArrowRight />
              </Button>
            </Link>
            <Button
              size="lg"
              variant="outline"
              className={outlineButton}
              onClick={() => setOrgNotice(true)}
            >
              Are you an Organization? <ArrowUpRight />
            </Button>
          </div>
          {orgNotice && (
            <p role="status" className="mt-4 text-sm text-muted-foreground">
              Organization workspaces are coming soon. Candidates can start practicing today.
            </p>
          )}
          <div className="mt-12 flex items-center gap-5 border-t border-foreground/15 pt-5 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-brand" /> Encrypted voice & identity
            </span>
            <span className="flex items-center gap-2">
              <Zap className="size-4 text-brand" /> Adaptive in real time
            </span>
          </div>
        </div>
        <div className="relative min-h-[560px] overflow-hidden bg-brand p-6 text-white md:p-10">
          <HeroPanelAnimation />
          <div className="relative mx-auto flex h-full max-w-xl flex-col justify-center">
            <div className="mb-4 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-white/65">
              <span>Live adaptive panel</span>
              <span className="flex items-center gap-2">
                <i className="size-2 rounded-full bg-highlight" /> Listening
              </span>
            </div>
            <div className="border border-white/20 bg-[#20192a]/90 p-5 shadow-[10px_10px_0_#f2dc47] md:p-7">
              <div className="flex items-center gap-4 border-b border-white/10 pb-5">
                <EchoOrb mode="speaking" />
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-[#cbbddd]">
                    Alex · Technical Interviewer
                  </p>
                  <h2 className="mt-1 text-xl font-medium">“Let’s follow that decision.”</h2>
                </div>
              </div>
              <div className="py-8">
                <p className="font-mono text-[10px] uppercase tracking-widest text-highlight">
                  System design · Follow-up
                </p>
                <p className="mt-3 text-2xl leading-tight md:text-3xl">
                  How would your architecture change if traffic grew tenfold overnight?
                </p>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {PERSONA_LIST.map((p, i) => (
                  <PersonaTile key={p.id} persona={p.id} active={i === 0} dark />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="grid border-b border-foreground/15 md:grid-cols-3">
        {FEATURES.map(([n, title, description, Icon]) => (
          <article
            key={n}
            className="border-b border-foreground/15 p-8 last:border-0 md:border-b-0 md:border-r md:last:border-r-0"
          >
            <div className="flex justify-between">
              <span className="font-mono text-xs text-brand">{n}</span>
              <Icon className="size-5" />
            </div>
            <h3 className="mt-12 text-2xl font-semibold">{title}</h3>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>
          </article>
        ))}
      </section>
      <section className="bg-[#16141f] px-6 py-24 text-white md:px-12">
        <div className="mx-auto max-w-6xl">
          <p className="mb-8 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.3em] text-white/70">
            <span className="h-px w-8 bg-white/40" />
            The panel
          </p>
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
            <h2 className="max-w-2xl text-5xl font-semibold leading-[1.05] tracking-tight md:text-7xl">
              Five perspectives.
              <br />
              <span className="text-highlight">One continuous interview.</span>
            </h2>
            <p className="max-w-sm text-sm leading-6 text-white/60">
              The right interviewer steps forward at the right moment, while shared context keeps
              every handoff seamless.
            </p>
          </div>
          <div className="mt-16 grid gap-px bg-white/10 sm:grid-cols-2 lg:grid-cols-5">
            {PERSONA_LIST.map((p, i) => (
              <div key={p.id} className="bg-[#16141f] px-6 py-8">
                <span
                  className={cn(
                    "grid size-11 place-items-center border font-mono",
                    i === 0
                      ? "border-highlight bg-highlight text-highlight-foreground"
                      : "border-white/25 text-white",
                  )}
                >
                  {p.initial}
                </span>
                <h3
                  className={cn(
                    "mt-10 text-lg font-semibold",
                    i === 0 ? "text-highlight" : "text-white",
                  )}
                >
                  {p.name}
                </h3>
                <p className="mt-1 text-xs text-white/55">{p.title}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
