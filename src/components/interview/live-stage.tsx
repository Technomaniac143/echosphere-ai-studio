import type { Ref } from "react";
import { Loader2, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { EchoOrb, type EchoMode } from "@/components/brand";
import { AVATAR_VIDEO_ID } from "@/hooks/use-room-media";
import type { AvatarState } from "@/lib/media/avatar";
import type { DeviceState } from "@/lib/media/rtc";
import { PERSONAS, type PersonaId } from "@/lib/personas";
import { cn } from "@/lib/utils";

/**
 * The main stage: the panel's live video avatar, labelled with whoever is
 * speaking. Until the video is playing it shows the active panelist's card.
 */
export function AvatarStageView({
  persona,
  avatar,
  mode,
  focus,
  children,
}: {
  persona: PersonaId;
  avatar: AvatarState;
  mode: EchoMode;
  focus: string | undefined;
  /** Overlaid in the corner: the candidate's self-view. */
  children?: React.ReactNode;
}) {
  const p = PERSONAS[persona];
  // A shared avatar ("panel") hosts every panelist; otherwise it must be this one's.
  const showingVideo =
    avatar.status === "live" && (avatar.key === "panel" || avatar.key === persona);
  const connecting = avatar.status === "connecting";

  return (
    <div className="relative aspect-video w-full overflow-hidden border border-foreground/15 bg-[#efe9f7]">
      <video
        id={AVATAR_VIDEO_ID}
        autoPlay
        playsInline
        className={cn(
          "absolute inset-0 size-full object-cover transition-opacity duration-500",
          showingVideo ? "opacity-100" : "opacity-0",
        )}
      />

      {!showingVideo && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="grid size-24 place-items-center rounded-full bg-brand text-4xl font-semibold text-white shadow-[4px_4px_0_#f2dc47]">
              {p.initial}
            </span>
            {connecting ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> {p.name} is joining…
              </p>
            ) : (
              <EchoOrb mode={mode} small />
            )}
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 border-t border-foreground/10 bg-white/90 px-4 py-3 backdrop-blur">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-brand">
            {p.name} · {p.title}
          </p>
          {focus && <p className="mt-1 hidden text-xs text-muted-foreground sm:block">{focus}</p>}
        </div>
        {showingVideo && mode === "speaking" && <EchoOrb mode="speaking" small />}
      </div>

      {children}
    </div>
  );
}

const CAMERA_COPY: Record<DeviceState, string> = {
  off: "Camera off",
  pending: "Starting camera…",
  on: "",
  blocked: "Camera blocked in your browser",
  missing: "No camera found",
  error: "Camera unavailable",
};

/** The candidate's own camera, top-right of the stage, labelled "You". */
export function SelfView({
  viewRef,
  camera,
  mic,
  micLive,
  onToggleCamera,
  className,
}: {
  viewRef: Ref<HTMLDivElement>;
  camera: DeviceState;
  mic: DeviceState;
  /** The microphone is currently capturing an answer. */
  micLive: boolean;
  onToggleCamera: () => void;
  className?: string;
}) {
  const canToggle = camera === "on" || camera === "off";
  const micBlocked = mic === "blocked" || mic === "missing" || mic === "error";

  return (
    <div
      className={cn(
        "absolute right-3 top-3 z-10 aspect-video w-32 overflow-hidden border border-foreground/20 bg-white shadow-[4px_4px_0_rgba(25,18,35,.12)] sm:w-44",
        className,
      )}
    >
      <div ref={viewRef} className={cn("size-full", camera !== "on" && "hidden")} />
      {camera !== "on" && (
        <div className="grid size-full place-items-center p-2 text-center text-[10px] leading-tight text-muted-foreground">
          <span className="flex flex-col items-center gap-1">
            {camera === "pending" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <VideoOff className="size-4" />
            )}
            {CAMERA_COPY[camera]}
          </span>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-foreground/10 bg-white/90 px-2 py-1">
        <span className="font-mono text-[9px] uppercase tracking-widest">You</span>
        <span className="flex items-center gap-1.5">
          <span
            title={
              micBlocked
                ? "Microphone unavailable: type your answers"
                : micLive
                  ? "Microphone on"
                  : "Microphone muted until your turn"
            }
            className={cn(
              "[&_svg]:size-3",
              micLive ? "text-brand" : micBlocked ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {micLive ? <Mic /> : <MicOff />}
          </span>
          {canToggle && (
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label={camera === "on" ? "Turn camera off" : "Turn camera on"}
              title={camera === "on" ? "Turn camera off" : "Turn camera on"}
              className="text-muted-foreground hover:text-foreground [&_svg]:size-3"
            >
              {camera === "on" ? <Video /> : <VideoOff />}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
