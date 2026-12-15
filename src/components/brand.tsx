import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LogOut, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { PERSONAS, type PersonaId } from "@/lib/personas";
import { cn } from "@/lib/utils";

/** EchoSphere's offset-shadow buttons and panels. */
export const violetButton =
  "rounded-none bg-brand px-5 font-semibold text-white shadow-[4px_4px_0_#16121d] hover:bg-brand/90 hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#16121d] disabled:shadow-none";
export const outlineButton =
  "rounded-none border-foreground/30 bg-transparent shadow-none hover:bg-foreground hover:text-background";
export const panel = "border border-foreground/15 bg-card shadow-[6px_6px_0_rgba(25,18,35,.09)]";
export const pageBackground = "min-h-screen bg-[#f7f4fb] text-foreground";

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link
      to="/"
      className={cn(
        "flex items-center gap-2 text-lg font-bold tracking-tight",
        dark && "text-white",
      )}
    >
      <span className="grid size-8 place-items-center bg-brand text-white shadow-[3px_3px_0_#f2dc47]">
        <Radio className="size-4" />
      </span>
      EchoSphere
    </Link>
  );
}

export function SiteHeader({ children }: { children?: ReactNode }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const name = (user?.user_metadata?.["full_name"] as string | undefined) || user?.email || "";
  const initials =
    name
      .split(/[\s@.]+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  return (
    <header className="relative z-40 flex h-16 items-center justify-between border-b border-foreground/15 bg-background px-5 md:px-9">
      <Logo />
      <div className="flex items-center gap-3">
        {children}
        <span className="hidden items-center gap-2 text-xs text-muted-foreground md:flex">
          <span className="size-2 rounded-full bg-success" /> AI ONLINE
        </span>
        {user ? (
          <>
            <Link to="/dashboard">
              <Button variant="ghost" size="sm">
                Dashboard
              </Button>
            </Link>
            <span
              title={name}
              className="grid size-9 place-items-center border border-foreground/20 bg-white text-sm font-semibold"
            >
              {initials}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              onClick={async () => {
                await supabase.auth.signOut();
                await navigate({ to: "/" });
              }}
            >
              <LogOut className="size-4" />
            </Button>
          </>
        ) : (
          <Link to="/auth">
            <Button variant="ghost" size="sm">
              Sign in
            </Button>
          </Link>
        )}
      </div>
    </header>
  );
}

export function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <div
      className={cn(
        "mb-4 flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[.18em]",
        dark ? "text-[#bcb0c8]" : "text-brand",
      )}
    >
      <span className="h-px w-6 bg-current" />
      {children}
    </div>
  );
}

export type EchoMode = "idle" | "listening" | "thinking" | "speaking";

/** The pulsing voice orb used wherever the AI is "present". */
export function EchoOrb({ mode = "idle", small = false }: { mode?: EchoMode; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid shrink-0 rounded-full bg-brand text-white",
        mode !== "idle" && "echo-pulse",
        small ? "size-11" : "size-16",
      )}
    >
      <span className="absolute inset-[5px] rounded-full border border-white/30" />
      <span className="flex h-full items-center justify-center gap-[3px]">
        {[0.5, 0.85, 1, 0.65, 0.4].map((height, i) => (
          <i
            key={i}
            className={cn("w-[2px] rounded-full bg-white", mode !== "idle" && "echo-wave")}
            style={{ height: `${height * (small ? 16 : 23)}px`, animationDelay: `${i * 90}ms` }}
          />
        ))}
      </span>
    </span>
  );
}

/** A persona tile in the style of the landing page panel. */
export function PersonaTile({
  persona,
  active = false,
  dark = true,
  detail,
}: {
  persona: PersonaId;
  active?: boolean;
  dark?: boolean;
  detail?: string;
}) {
  const p = PERSONAS[persona];
  return (
    <div
      className={cn(
        "border p-2.5 transition-colors",
        active
          ? "border-highlight bg-highlight text-highlight-foreground"
          : dark
            ? "border-white/15 bg-white/5 text-white"
            : "border-foreground/15 bg-white",
      )}
    >
      <span className="grid size-7 place-items-center border border-current font-mono text-xs">
        {p.initial}
      </span>
      <p className="mt-2 text-xs font-semibold">{p.name}</p>
      <p className="hidden text-[9px] opacity-60 md:block">{detail ?? p.title}</p>
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="border-l-4 border-destructive bg-destructive/10 px-4 py-3 text-sm">
      {children}
    </p>
  );
}
