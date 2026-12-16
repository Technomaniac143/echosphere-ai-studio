import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorNote, Logo, violetButton } from "@/components/brand";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { cn, errorMessage } from "@/lib/utils";

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Sign in — EchoSphere" },
      { name: "description", content: "Sign in or create your EchoSphere account." },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup";

function AuthPage() {
  const session = useSession();
  if (session.loading) return null;
  // Already signed in: go straight to the dashboard (after hydration, not during it).
  if (session.user) return <Navigate to="/dashboard" replace />;
  return <AuthForm />;
}

function AuthForm() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          setNotice("Check your inbox to confirm your email, then sign in.");
          setMode("signin");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      await navigate({ to: "/dashboard" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const signup = mode === "signup";

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col justify-center bg-[#f7f4fb] px-6 py-12 md:px-16 lg:px-24">
        <div className="mb-10">
          <Logo />
        </div>
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
          {signup ? "Create your account." : "Welcome back."}
        </h1>
        <p className="mt-3 text-muted-foreground">
          {signup
            ? "Start practicing with an AI interview panel that adapts to you."
            : "Sign in to continue practicing with your AI interview panel."}
        </p>

        <div
          role="tablist"
          className="mt-8 grid w-full max-w-md grid-cols-2 border border-foreground/15 bg-white"
        >
          {(["signin", "signup"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn(
                "h-10 text-sm font-medium",
                mode === m ? "bg-brand text-white" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m === "signin" ? "Sign in" : "Sign up"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-6 max-w-md space-y-4">
          {signup && (
            <div className="space-y-2">
              <Label htmlFor="name">Full name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
                className="h-12 rounded-none border-foreground/20"
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
              required
              className="h-12 rounded-none border-foreground/20"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={signup ? "new-password" : "current-password"}
                required
                minLength={8}
                className="h-12 rounded-none border-foreground/20 pr-10"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {signup && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
          </div>

          {error && <ErrorNote>{error}</ErrorNote>}
          {notice && <p className="text-sm text-success">{notice}</p>}

          <Button type="submit" disabled={loading} className={cn(violetButton, "h-12 w-full")}>
            {loading && <Loader2 className="animate-spin" />}
            {signup ? "Create account" : "Sign in"}
          </Button>
        </form>
      </div>

      <div className="hidden flex-col justify-center bg-brand p-16 text-white lg:flex">
        <p className="font-mono text-xs uppercase tracking-[.2em] text-highlight">
          Candidate workspace
        </p>
        <h2 className="mt-6 max-w-md text-4xl font-semibold leading-tight">
          A quiet, intelligent space to sharpen how you answer.
        </h2>
        <p className="mt-6 max-w-md leading-relaxed text-white/70">
          Upload your resume or name your target role, interview with a coordinated AI panel, and
          get an evidence-backed report with a plan for what to practice next.
        </p>
      </div>
    </main>
  );
}
