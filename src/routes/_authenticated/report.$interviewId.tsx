import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { ReactNode } from "react";
import { ArrowRight, Loader2, Printer, Quote, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { PERSONAS } from "@/lib/personas";
import { getReport } from "@/lib/api/reports.functions";
import type { Report } from "@/lib/types";
import { cn, formatDate, errorMessage } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/report/$interviewId")({
  head: () => ({ meta: [{ title: "Interview report — EchoSphere" }] }),
  component: ReportPage,
});

function ReportPage() {
  const { interviewId } = Route.useParams();
  const fetchReport = useServerFn(getReport);
  const report = useQuery({
    queryKey: ["report", interviewId],
    queryFn: () => fetchReport({ data: { interviewId } }),
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });

  return (
    <main className={pageBackground}>
      <div className="print:hidden">
        <SiteHeader />
      </div>
      <div className="mx-auto max-w-5xl px-5 py-14 md:px-10">
        {report.isPending ? (
          <div className={cn(panel, "flex flex-col items-center gap-5 p-14 text-center")}>
            <EchoOrb mode="thinking" />
            <h1 className="text-2xl font-semibold">Your panel is reviewing the interview…</h1>
            <p className="max-w-md text-sm text-muted-foreground">
              Each interviewer scores the answers from their own angle, then the panel compares
              notes. This takes about 20 seconds.
            </p>
            <Loader2 className="size-5 animate-spin text-brand" />
          </div>
        ) : report.isError ? (
          <div className="space-y-5">
            <ErrorNote>{errorMessage(report.error)}</ErrorNote>
            <div className="flex gap-3">
              <Button className={violetButton} onClick={() => void report.refetch()}>
                Try again
              </Button>
              <Link to="/dashboard">
                <Button variant="outline" className={outlineButton}>
                  Dashboard
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <ReportView report={report.data} />
        )}
      </div>
    </main>
  );
}

function ReportView({ report }: { report: Report }) {
  return (
    <article>
      <Eyebrow>Interview report · {formatDate(report.date)}</Eyebrow>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl font-semibold tracking-[-.04em] md:text-6xl">
            {report.role}
            <br />
            <span className="text-brand">at {report.company}.</span>
          </h1>
          <p className="mt-3 capitalize text-muted-foreground">{report.difficulty} difficulty</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" className={outlineButton} onClick={() => window.print()}>
            <Printer /> Save as PDF
          </Button>
          <Link to="/start">
            <Button className={violetButton}>
              <RotateCcw /> Practice again
            </Button>
          </Link>
        </div>
      </div>

      <section className="mt-10 grid gap-px bg-foreground/10 md:grid-cols-[240px_1fr]">
        <div className="bg-brand p-7 text-white">
          <p className="font-mono text-[10px] uppercase tracking-widest text-white/70">Overall</p>
          <p className="mt-3 text-7xl font-semibold">{report.overallScore}</p>
          <p className="mt-3 inline-block bg-highlight px-2 py-1 text-xs font-semibold text-highlight-foreground">
            {report.recommendation}
          </p>
        </div>
        <div className="bg-card p-7">
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Panel summary
          </p>
          <p className="mt-3 text-lg leading-8">{report.summary}</p>
        </div>
      </section>

      <Section title="How each interviewer saw you">
        <div className="grid gap-4 md:grid-cols-2">
          {report.personaScores.map((s) => {
            const p = PERSONAS[s.persona];
            return (
              <div key={s.persona} className={cn(panel, "p-6")}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center bg-foreground font-mono text-white">
                      {p.initial}
                    </span>
                    <div>
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-xs text-muted-foreground">{p.title}</p>
                    </div>
                  </div>
                  <span className="text-4xl font-semibold text-brand">{s.score}</span>
                </div>
                <p className="mt-4 text-sm leading-6">“{s.verdict}”</p>
                {s.evidence.length > 0 && (
                  <ul className="mt-4 space-y-2 border-t border-foreground/10 pt-4">
                    {s.evidence.map((e) => (
                      <li key={e} className="flex gap-2 text-xs leading-5 text-muted-foreground">
                        <Quote className="mt-0.5 size-3 shrink-0 text-brand" /> {e}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {report.disagreements.length > 0 && (
        <Section title="Where the panel disagreed">
          <div className="space-y-3">
            {report.disagreements.map((d) => (
              <div key={d.topic} className="border-l-4 border-highlight bg-card p-5">
                <p className="font-semibold">{d.topic}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{d.detail}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Competencies">
        <div className={cn(panel, "space-y-5 p-6")}>
          {report.competencies.map((c) => (
            <div key={c.name}>
              <div className="flex justify-between text-sm">
                <span className="font-semibold">{c.name}</span>
                <b>{c.score}</b>
              </div>
              <div className="mt-2 h-2 bg-muted">
                <div className="h-full bg-brand" style={{ width: `${c.score}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{c.note}</p>
            </div>
          ))}
        </div>
      </Section>

      <div className="grid gap-5 md:grid-cols-2">
        <Section title="What went well">
          <List items={report.strengths} marker="text-success" />
        </Section>
        <Section title="Where you lost points">
          <List items={report.improvements} marker="text-destructive" />
        </Section>
      </div>

      <Section title="Tips for your next interview">
        <div className="grid gap-4 md:grid-cols-2">
          {report.tips.map((tip, i) => (
            <div key={tip.title} className={cn(panel, "p-6")}>
              <p className="font-mono text-xs text-brand">0{i + 1}</p>
              <p className="mt-2 font-semibold">{tip.title}</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{tip.detail}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Your practice roadmap">
        <ol className="relative space-y-6 border-l-2 border-brand/30 pl-6">
          {report.roadmap.map((step) => (
            <li key={step.title} className="relative">
              <span className="absolute -left-[31px] top-1 size-3 rounded-full bg-brand" />
              <p className="font-mono text-[10px] uppercase tracking-widest text-brand">
                {step.timeframe}
              </p>
              <p className="mt-1 font-semibold">{step.title}</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{step.detail}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Transcript">
        <details className={cn(panel, "p-6")}>
          <summary className="cursor-pointer text-sm font-semibold">
            Show the full conversation ({report.transcript.length} turns)
          </summary>
          <ol className="mt-5 space-y-4">
            {report.transcript.map((t) => (
              <li key={t.seq}>
                <p className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                  {t.speaker === "panel" ? PERSONAS[t.persona ?? "alex"].name : "You"}
                </p>
                <p className="mt-1 text-sm leading-6">{t.content}</p>
              </li>
            ))}
          </ol>
        </details>
      </Section>

      <div className="mt-14 flex justify-center print:hidden">
        <Link to="/dashboard">
          <Button variant="outline" className={outlineButton}>
            Back to dashboard <ArrowRight />
          </Button>
        </Link>
      </div>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12 break-inside-avoid">
      <h2 className="mb-5 text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function List({ items, marker }: { items: string[]; marker: string }) {
  return (
    <ul className={cn(panel, "space-y-3 p-6")}>
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-sm leading-6">
          <span className={cn("font-bold", marker)}>•</span>
          {item}
        </li>
      ))}
    </ul>
  );
}
