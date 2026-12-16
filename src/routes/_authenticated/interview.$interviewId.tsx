import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  EchoOrb,
  ErrorNote,
  Logo,
  PersonaTile,
  outlineButton,
  violetButton,
  type EchoMode,
} from "@/components/brand";
import { AvatarStageView, SelfView } from "@/components/interview/live-stage";
import { useRoomMedia, type RoomMediaState } from "@/hooks/use-room-media";
import { PERSONAS } from "@/lib/personas";
import { endInterview, getInterview, panelTurn } from "@/lib/api/interviews.functions";
import { listen, speak, speechSupport, stopSpeaking, type Listener } from "@/lib/speech";
import type { InterviewDetail, Turn } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/interview/$interviewId")({
  head: () => ({ meta: [{ title: "Interview room — EchoSphere" }] }),
  component: InterviewPage,
});

type Phase = "lobby" | "speaking" | "answering" | "thinking" | "finishing";

function InterviewPage() {
  const { interviewId } = Route.useParams();
  const fetchInterview = useServerFn(getInterview);
  const query = useQuery({
    queryKey: ["interview", interviewId],
    queryFn: () => fetchInterview({ data: { interviewId } }),
    refetchOnWindowFocus: false,
  });

  if (query.isPending) {
    return (
      <Shell>
        <p className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Preparing your interview room…
        </p>
      </Shell>
    );
  }
  if (query.isError) {
    return (
      <Shell>
        <div className="max-w-md space-y-4">
          <ErrorNote>{errorMessage(query.error)}</ErrorNote>
          <Link to="/dashboard">
            <Button className={violetButton}>Back to dashboard</Button>
          </Link>
        </div>
      </Shell>
    );
  }
  return <Room interview={query.data} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f4fb] p-6 text-foreground">
      {children}
    </main>
  );
}

function Room({ interview }: { interview: InterviewDetail }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const nextTurn = useServerFn(panelTurn);
  const finish = useServerFn(endInterview);
  const support = useRef(speechSupport()).current;
  const media = useRoomMedia(interview.id);
  const { transcription } = media.state;
  /** Voice answers: Agora speech-to-text when available, else the browser's recogniser. */
  const canDictate = support.listen || transcription;

  const [turns, setTurns] = useState<Turn[]>(interview.turns);
  const [asked, setAsked] = useState(interview.questionsAsked);
  const [phase, setPhase] = useState<Phase>("lobby");
  const [voiceOn, setVoiceOn] = useState(support.speak);
  const [micOn, setMicOn] = useState(support.listen);
  const [listening, setListening] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [closing, setClosing] = useState(false);
  const listener = useRef<Listener | null>(null);
  /** Identifies the panel turn currently being presented; stale callbacks check it. */
  const presentToken = useRef(0);

  const current = [...turns].reverse().find((t) => t.speaker === "panel") ?? null;
  const activePersona = current?.persona ?? interview.plan.panel[0]!.persona;
  const persona = PERSONAS[activePersona];
  const focus = interview.plan.panel.find((m) => m.persona === activePersona)?.focus;
  const finished = interview.status === "completed" || interview.status === "abandoned";

  // Agora speech-to-text came online: voice answers work in any browser now.
  useEffect(() => {
    if (transcription) setMicOn(true);
  }, [transcription]);

  /** Stops the panel mid-sentence, whichever voice is speaking. */
  const { interrupt, dictate, speak: avatarSpeak, leave } = media;
  const hush = useCallback(() => {
    interrupt();
    stopSpeaking();
  }, [interrupt]);

  const stopListening = useCallback(() => {
    listener.current?.stop();
    listener.current = null;
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (listener.current) return;
    const handlers = {
      onText: setAnswer,
      onError: (message: string) => {
        setError(message);
        listener.current = null;
        setListening(false);
      },
    };
    const handle = dictate(handlers) ?? listen(handlers);
    listener.current = handle;
    setListening(!!handle);
  }, [dictate]);

  useEffect(
    () => () => {
      stopListening();
      stopSpeaking();
    },
    [stopListening],
  );

  /** Shows the panelist on video, or speaks with the browser voice when no avatar can. */
  const voice = useCallback(
    async (turn: Turn) => {
      const persona = turn.persona ?? "alex";
      const result = await avatarSpeak(persona, turn.content);
      if (result === "unavailable") await speak(turn.content, PERSONAS[persona]);
    },
    [avatarSpeak],
  );

  const wrapUp = useCallback(async () => {
    stopListening();
    setPhase("finishing");
    void leave();
    try {
      const { status } = await finish({ data: { interviewId: interview.id } });
      await queryClient.invalidateQueries({ queryKey: ["interviews"] });
      if (status === "completed") {
        await navigate({ to: "/report/$interviewId", params: { interviewId: interview.id } });
      } else {
        await navigate({ to: "/dashboard" });
      }
    } catch (e) {
      setError(errorMessage(e));
      setPhase("answering");
    }
  }, [finish, interview.id, leave, navigate, queryClient, stopListening]);

  /** Shows (and speaks) a panel turn, then hands the floor to the candidate. */
  const present = useCallback(
    async (turn: Turn, done: boolean) => {
      const token = ++presentToken.current;
      setClosing(done);
      setAnswer("");
      setPhase("speaking");
      if (voiceOn) await voice(turn);
      // Without voice, give the candidate time to read the closing remark.
      else if (done) await new Promise((resolve) => setTimeout(resolve, 4000));
      if (token !== presentToken.current) return; // the candidate already moved on
      if (done) {
        await wrapUp();
        return;
      }
      setPhase("answering");
      if (micOn) startListening();
    },
    [micOn, startListening, voice, voiceOn, wrapUp],
  );

  const advance = useCallback(
    async (text?: string) => {
      setError(null);
      setPhase("thinking");
      try {
        const result = await nextTurn({
          data: { interviewId: interview.id, ...(text ? { answer: text } : {}) },
        });
        setTurns((prev) => {
          const withAnswer =
            text && prev.at(-1)?.speaker === "panel"
              ? [
                  ...prev,
                  {
                    seq: result.turn.seq - 1,
                    speaker: "candidate" as const,
                    persona: null,
                    content: text,
                    createdAt: new Date().toISOString(),
                  },
                ]
              : prev;
          return withAnswer.some((t) => t.seq === result.turn.seq)
            ? withAnswer
            : [...withAnswer, result.turn];
        });
        setAsked(result.questionsAsked);
        await present(result.turn, result.done);
      } catch (e) {
        setError(errorMessage(e));
        setPhase(text || turns.length > 0 ? "answering" : "lobby");
        if (text) setAnswer(text);
      }
    },
    [interview.id, nextTurn, present, turns.length],
  );

  const canAnswer = (phase === "answering" || phase === "speaking") && !closing;

  function submitAnswer() {
    const text = answer.trim();
    if (!text || !canAnswer) return;
    presentToken.current++;
    hush();
    stopListening();
    void advance(text);
  }

  function toggleMic() {
    if (listening) {
      stopListening();
      setMicOn(false);
    } else {
      setMicOn(true);
      if (canAnswer) startListening();
    }
  }

  function toggleVoice() {
    if (voiceOn) hush();
    setVoiceOn((v) => !v);
  }

  const orbMode: EchoMode =
    phase === "speaking"
      ? "speaking"
      : phase === "thinking"
        ? "thinking"
        : listening
          ? "listening"
          : "idle";
  const answeredCount = turns.filter((t) => t.speaker === "candidate").length;

  if (finished) {
    return (
      <Shell>
        <div className="max-w-md text-center">
          <h1 className="text-3xl font-semibold">This interview has ended.</h1>
          <div className="mt-6 flex justify-center gap-3">
            {interview.status === "completed" && (
              <Link to="/report/$interviewId" params={{ interviewId: interview.id }}>
                <Button className={violetButton}>View report</Button>
              </Link>
            )}
            <Link to="/dashboard">
              <Button variant="outline" className={outlineButton}>
                Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-[#f7f4fb] text-foreground">
      <header className="flex h-16 items-center justify-between border-b border-foreground/15 bg-background px-5 md:px-8">
        <Logo />
        <div className="hidden text-center md:block">
          <p className="text-sm font-semibold">
            {interview.role} · {interview.company}
          </p>
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Question {Math.max(asked, 1)} of {interview.questionCount} · {interview.difficulty}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <IconToggle
            label={voiceOn ? "Mute the panel's voice" : "Turn on the panel's voice"}
            active={voiceOn}
            disabled={!support.speak}
            onClick={toggleVoice}
          >
            {voiceOn ? <Volume2 /> : <VolumeX />}
          </IconToggle>
          <IconToggle
            label="Show conversation"
            active={showHistory}
            onClick={() => setShowHistory((v) => !v)}
          >
            <MessageSquare />
          </IconToggle>
          <Button
            size="sm"
            onClick={() => setConfirmEnd(true)}
            disabled={phase === "finishing"}
            className="rounded-none bg-red-500 text-white hover:bg-red-600"
          >
            <X /> End
          </Button>
        </div>
      </header>

      <div className="h-1 bg-foreground/10">
        <div
          className="h-full bg-brand transition-all"
          style={{ width: `${Math.min(100, (asked / interview.questionCount) * 100)}%` }}
        />
      </div>

      <div className="flex flex-1">
        <section className="flex flex-1 flex-col items-center justify-center px-5 py-10">
          <div className="w-full max-w-3xl">
            <div className="mb-4 flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              <span>Live adaptive panel</span>
              <span className="flex items-center gap-2">
                <i
                  className={cn(
                    "size-2 rounded-full",
                    phase === "speaking"
                      ? "bg-brand"
                      : listening
                        ? "bg-highlight"
                        : "bg-foreground/30",
                  )}
                />
                {phase === "speaking"
                  ? `${persona.name} is speaking`
                  : phase === "thinking"
                    ? "Panel is thinking"
                    : phase === "finishing"
                      ? "Preparing your report"
                      : listening
                        ? "Listening"
                        : phase === "answering"
                          ? "Your turn"
                          : "Ready"}
              </span>
            </div>

            <div className="relative border border-foreground/15 bg-white p-5 shadow-[10px_10px_0_#f2dc47] md:p-8">
              {media.state.rtcEnabled && (
                <SelfView
                  viewRef={media.selfViewRef}
                  camera={media.state.camera}
                  mic={media.state.mic}
                  micLive={listening}
                  onToggleCamera={() => media.setCameraOn(media.state.camera !== "on")}
                  className="right-8 top-8 md:right-11 md:top-11"
                />
              )}

              {media.state.avatarEnabled ? (
                <AvatarStageView
                  persona={activePersona}
                  avatar={media.state.avatar}
                  mode={orbMode}
                  focus={focus}
                />
              ) : (
                <div className="flex min-h-16 items-center gap-4 border-b border-foreground/10 pb-5">
                  <EchoOrb mode={orbMode} />
                  <div className={cn(media.state.rtcEnabled && "pr-36 sm:pr-48")}>
                    <p className="font-mono text-[10px] uppercase tracking-widest text-brand">
                      {persona.name} · {persona.title}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{focus}</p>
                  </div>
                </div>
              )}

              <div className={cn("py-8", media.state.avatarEnabled ? "min-h-28" : "min-h-40")}>
                {phase === "lobby" ? (
                  <Lobby
                    interview={interview}
                    resuming={turns.length > 0}
                    voice={support}
                    live={media.state}
                    onStart={() => {
                      // Ask for camera/mic and open the media room inside the click,
                      // so the browser allows the avatar's audio to play.
                      void media.connect();
                      if (current && turns.at(-1)?.speaker === "panel") {
                        void present(current, asked > interview.questionCount);
                      } else void advance();
                    }}
                  />
                ) : phase === "thinking" && !current ? (
                  <p className="flex items-center gap-3 text-xl text-muted-foreground">
                    <Loader2 className="animate-spin" /> Your panel is joining…
                  </p>
                ) : phase === "finishing" ? (
                  <p className="flex items-center gap-3 text-xl text-muted-foreground">
                    <Loader2 className="animate-spin" /> The panel is writing your report…
                  </p>
                ) : (
                  <p
                    className={cn(
                      "text-2xl leading-snug md:text-3xl",
                      phase === "thinking" && "opacity-40",
                    )}
                  >
                    {current?.content}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {interview.plan.panel.map((m) => (
                  <PersonaTile
                    key={m.persona}
                    persona={m.persona}
                    active={m.persona === activePersona}
                  />
                ))}
              </div>
            </div>

            {phase !== "lobby" && phase !== "finishing" && (
              <div className="mt-8">
                <label
                  htmlFor="answer"
                  className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  Your answer {listening && "· speak naturally, edit before sending if needed"}
                </label>
                <textarea
                  id="answer"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submitAnswer();
                  }}
                  disabled={!canAnswer}
                  rows={4}
                  maxLength={6000}
                  placeholder={
                    canAnswer
                      ? canDictate
                        ? "Speak your answer, or type it here…"
                        : "Type your answer here…"
                      : ""
                  }
                  className="mt-2 w-full resize-none border border-foreground/20 bg-white p-4 text-base text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-brand disabled:opacity-50"
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <Button
                    type="button"
                    onClick={toggleMic}
                    disabled={!canDictate || !canAnswer}
                    title={canDictate ? undefined : "Voice input needs Chrome or Edge"}
                    className={cn(
                      "rounded-none",
                      listening
                        ? "bg-highlight text-highlight-foreground hover:bg-highlight/90"
                        : "border border-foreground/20 bg-white text-foreground hover:bg-foreground/5",
                    )}
                  >
                    {listening ? <Mic /> : <MicOff />}
                    {listening ? "Listening" : "Answer by voice"}
                  </Button>
                  {phase === "speaking" && voiceOn ? (
                    <button
                      type="button"
                      onClick={hush}
                      className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Skip to my answer
                    </button>
                  ) : (
                    <span className="hidden text-xs text-muted-foreground sm:block">
                      Ctrl + Enter to send
                    </span>
                  )}
                  <Button
                    onClick={submitAnswer}
                    disabled={!canAnswer || !answer.trim()}
                    className={violetButton}
                  >
                    {phase === "thinking" ? <Loader2 className="animate-spin" /> : <Send />}
                    Send answer
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <div className="mt-5 text-foreground">
                <ErrorNote>
                  <span>{error}</span>
                </ErrorNote>
              </div>
            )}
          </div>
        </section>

        {showHistory && (
          <aside className="hidden w-96 shrink-0 overflow-y-auto border-l border-foreground/15 bg-white p-5 lg:block">
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              Conversation · {answeredCount} answers
            </p>
            <ol className="mt-4 space-y-4">
              {turns.map((t) => (
                <li key={t.seq}>
                  <p
                    className={cn(
                      "font-mono text-[9px] uppercase tracking-widest",
                      t.speaker === "panel" ? "text-brand" : "text-muted-foreground",
                    )}
                  >
                    {t.speaker === "panel" ? PERSONAS[t.persona ?? "alex"].name : "You"}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-foreground/85">{t.content}</p>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>

      {confirmEnd && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-5">
          <div
            role="dialog"
            aria-modal
            className="w-full max-w-md border border-foreground/20 bg-white p-6 text-foreground shadow-2xl"
          >
            <h2 className="text-xl font-semibold">End the interview now?</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              {answeredCount >= 2
                ? "Your panel will score the answers you've given so far and write your report."
                : "You haven't answered enough questions for a report yet. Ending now closes this interview without a score."}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="outline"
                className={outlineButton}
                onClick={() => setConfirmEnd(false)}
              >
                Keep going
              </Button>
              <Button
                className={violetButton}
                onClick={() => {
                  setConfirmEnd(false);
                  hush();
                  void wrapUp();
                }}
              >
                {answeredCount >= 2 ? "End and get report" : "End interview"} <ArrowRight />
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function Lobby({
  interview,
  resuming,
  voice,
  live,
  onStart,
}: {
  interview: InterviewDetail;
  resuming: boolean;
  voice: { speak: boolean; listen: boolean };
  live: RoomMediaState;
  onStart: () => void;
}) {
  const panelIntro = live.avatarEnabled
    ? "Your panel appears on video and asks each question aloud."
    : "The panel speaks each question aloud.";
  return (
    <div>
      <p className="text-2xl leading-snug md:text-3xl">
        {resuming
          ? "Welcome back. Your panel is ready to pick up where you left off."
          : `Your ${interview.company} panel is ready.`}
      </p>
      <p className="mt-3 text-sm text-muted-foreground">
        {live.rtcEnabled
          ? `${panelIntro} Answer by voice or by typing. Allow camera and microphone access when your browser asks.`
          : voice.listen
            ? `${panelIntro} Answer by voice or by typing. Allow microphone access when your browser asks.`
            : voice.speak || live.avatarEnabled
              ? `${panelIntro} Voice answers need Chrome or Edge, so type your answers here.`
              : "Read each question and type your answers."}
      </p>
      <Button onClick={onStart} className={cn(violetButton, "mt-6")}>
        {resuming ? "Resume interview" : "Start interview"} <ArrowRight />
      </Button>
    </div>
  );
}

function IconToggle({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-9 place-items-center border [&_svg]:size-4",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-foreground/20 bg-white text-muted-foreground hover:text-foreground",
        disabled && "opacity-40",
      )}
    >
      {children}
    </button>
  );
}
