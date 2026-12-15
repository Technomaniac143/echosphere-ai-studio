import { useRef, useState, type DragEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Loader2, Upload } from "lucide-react";
import { ErrorNote } from "@/components/brand";
import { supabase } from "@/integrations/supabase/client";
import { MAX_RESUME_BYTES, RESUME_BUCKET } from "@/lib/constants";
import { analyzeResume } from "@/lib/api/profile.functions";
import type { Profile } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

type Props = {
  currentFileName: string | null;
  onAnalyzed: (profile: Profile) => void;
};

/** Uploads a PDF resume to private storage and has the server analyze it. */
export function ResumeUpload({ currentFileName, onAnalyzed }: Props) {
  const analyze = useServerFn(analyzeResume);
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "uploading" | "analyzing">("idle");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.type !== "application/pdf") return setError("Please upload your resume as a PDF.");
    if (file.size > MAX_RESUME_BYTES) return setError("Resumes must be 5 MB or smaller.");

    try {
      setState("uploading");
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Your session expired. Please sign in again.");
      const path = `${data.user.id}/resume.pdf`;
      const { error: uploadError } = await supabase.storage
        .from(RESUME_BUCKET)
        .upload(path, file, { upsert: true, contentType: "application/pdf" });
      if (uploadError) throw new Error("Upload failed. Please try again.");

      setState("analyzing");
      onAnalyzed(await analyze({ data: { path, fileName: file.name } }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setState("idle");
      if (input.current) input.current.value = "";
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void handle(e.dataTransfer.files[0]);
  }

  const busy = state !== "idle";

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-3 border-2 border-dashed bg-white px-6 py-10 text-center transition",
          dragging ? "border-brand bg-brand/5" : "border-foreground/20 hover:border-brand",
          busy && "cursor-wait",
        )}
      >
        {busy ? (
          <Loader2 className="size-7 animate-spin text-brand" />
        ) : currentFileName ? (
          <FileText className="size-7 text-brand" />
        ) : (
          <Upload className="size-7 text-brand" />
        )}
        <span className="font-semibold">
          {state === "uploading"
            ? "Uploading…"
            : state === "analyzing"
              ? "Reading your resume…"
              : currentFileName
                ? "Upload a different resume"
                : "Upload your resume"}
        </span>
        <span className="text-xs text-muted-foreground">
          {currentFileName && !busy ? `Current: ${currentFileName}` : "PDF, up to 5 MB"}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => void handle(e.target.files?.[0])}
      />
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </div>
  );
}
