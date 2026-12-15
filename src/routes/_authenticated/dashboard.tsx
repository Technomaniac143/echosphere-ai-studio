import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, FileText, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ErrorNote,
  Eyebrow,
  SiteHeader,
  outlineButton,
  pageBackground,
  panel,
  violetButton,
} from "@/components/brand";
import { StatusLabel } from "@/components/status-label";
import { listInterviews } from "@/lib/api/interviews.functions";
import { getProfile } from "@/lib/api/profile.functions";
import type { InterviewSummary } from "@/lib/types";
import { cn, formatDate, errorMessage } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — EchoSphere" }] }),
  component: DashboardPage,
});

function DashboardPage() {
  const fetchProfile = useServerFn(getProfile);
  const fetchInterviews = useServerFn(listInterviews);
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => fetchProfile() });
  const interviews = useQuery({ queryKey: ["interviews"], queryFn: () => fetchInterviews() });

  const firstName = profile.data?.fullName.split(" ")[0];
  const scored = (interviews.data ?? []).filter((i) => i.overallScore !== null);
  const average = scored.length
    ? Math.round(scored.reduce((sum, i) => sum + (i.overallScore ?? 0), 0) / scored.length)
    : null;

  return (
    <main className={pageBackground}>
      <SiteHeader />
      <div className="mx-auto max-w-5xl px-5 py-14 md:px-10">
        <Eyebrow>Candidate workspace</Eyebrow>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-4xl font-semibold tracking-[-.04em] md:text-6xl">
              {firstName ? `Welcome back, ${firstName}.` : "Welcome to EchoSphere."}
            </h1>
            <p className="mt-3 text-muted-foreground">
              {profile.data?.resume?.headline ||
                "Pick a target company and role, then interview with your AI panel."}
            </p>
          </div>
          <Link to="/start">
            <Button size="lg" className={violetButton}>
              <Plus /> New mock interview
            </Button>
          </Link>
        </div>

        <section className="mt-10 grid gap-px bg-foreground/10 sm:grid-cols-3">
          <Stat label="Interviews" value={interviews.data ? String(interviews.data.length) : "—"} />
          <Stat label="Average score" value={average === null ? "—" : String(average)} highlight />
          <Stat
            label="Resume"
            value={profile.data?.resumeFileName ? "On file" : "Not added"}
            note={profile.data?.resumeFileName ?? "Add one when you start an interview"}
          />
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-semibold">Your interviews</h2>
          {interviews.isPending ? (
            <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading interviews…
            </p>
          ) : interviews.isError ? (
            <div className="mt-6">
              <ErrorNote>{errorMessage(interviews.error)}</ErrorNote>
            </div>
          ) : interviews.data.length === 0 ? (
            <div className={cn(panel, "mt-6 p-10 text-center")}>
              <p className="text-lg font-semibold">No interviews yet</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Your first mock interview takes about 15 minutes. You'll get a full report at the
                end.
              </p>
              <Link to="/start">
                <Button className={cn(violetButton, "mt-6")}>
                  Start your first interview <ArrowRight />
                </Button>
              </Link>
            </div>
          ) : (
            <ul className={cn(panel, "mt-6 divide-y divide-foreground/10")}>
              {interviews.data.map((interview) => (
                <InterviewRow key={interview.id} interview={interview} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  note,
  highlight = false,
}: {
  label: string;
  value: string;
  note?: string;
  highlight?: boolean;
}) {
  return (
    <div className={cn("p-6", highlight ? "bg-brand text-white" : "bg-card")}>
      <p
        className={cn(
          "font-mono text-[10px] uppercase tracking-widest",
          highlight ? "text-white/70" : "text-muted-foreground",
        )}
      >
        {label}
      </p>
      <p className="mt-3 text-4xl font-semibold">{value}</p>
      {note && (
        <p className="mt-2 truncate text-xs text-muted-foreground" title={note}>
          {note}
        </p>
      )}
    </div>
  );
}

function InterviewRow({ interview }: { interview: InterviewSummary }) {
  const action =
    interview.status === "completed" ? (
      <Link to="/report/$interviewId" params={{ interviewId: interview.id }}>
        <Button size="sm" variant="outline" className={outlineButton}>
          <FileText /> Report
        </Button>
      </Link>
    ) : interview.status === "abandoned" ? null : (
      <Link to="/interview/$interviewId" params={{ interviewId: interview.id }}>
        <Button size="sm" className={violetButton}>
          {interview.status === "planned" ? "Start" : "Resume"} <ArrowRight />
        </Button>
      </Link>
    );

  return (
    <li className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <p className="font-semibold">
          {interview.role} · {interview.company}
        </p>
        <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          {formatDate(interview.createdAt)} ·{" "}
          <span className="capitalize">{interview.difficulty}</span> ·{" "}
          <StatusLabel status={interview.status} />
        </p>
      </div>
      <div className="flex items-center gap-5">
        {interview.overallScore !== null && (
          <span className="text-2xl font-semibold text-brand">{interview.overallScore}</span>
        )}
        {action}
      </div>
    </li>
  );
}
