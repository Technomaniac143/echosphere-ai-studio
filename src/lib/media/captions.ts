/**
 * Agora Real-Time STT captions, as pushed into the channel with
 * `enableJsonProtocol: true`: gzip-compressed JSON with a `transcript` field.
 * Docs: https://docs.agora.io/en/realtime-media/speech-to-text/build/process-transcription-data/parse-data
 */
export type Caption = { uid: number; key: string; text: string; isFinal: boolean };

type TranscriptJson = {
  transcript?: {
    uid?: number;
    text?: string;
    isFinal?: boolean;
    sentenceId?: number;
    textTs?: number;
    results?: { text?: string; isFinal?: boolean }[];
  };
};

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes); // detach from Agora's buffer
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/** Decodes one data-stream message. Returns null for anything that is not a transcript. */
export async function decodeCaption(payload: Uint8Array): Promise<Caption | null> {
  let json: TranscriptJson;
  try {
    const text = isGzip(payload) ? await gunzip(payload) : new TextDecoder().decode(payload);
    json = JSON.parse(text) as TranscriptJson;
  } catch {
    return null;
  }
  const t = json.transcript;
  if (!t) return null;
  const text =
    t.results && t.results.length > 0
      ? t.results.map((r) => r.text ?? "").join("")
      : (t.text ?? "");
  return {
    uid: Number(t.uid ?? 0),
    key: String(t.sentenceId ?? t.textTs ?? "0"),
    text: text.trim(),
    isFinal: !!t.isFinal,
  };
}

/**
 * Builds a running answer out of caption updates. Each sentence is replaced
 * as the recogniser refines it, and sentences are kept in arrival order.
 */
export class CaptionAccumulator {
  private sentences = new Map<string, string>();

  add(caption: Caption): string {
    if (caption.text) this.sentences.set(caption.key, caption.text);
    return this.text();
  }

  text(): string {
    return [...this.sentences.values()].join(" ").replace(/\s+/g, " ").trim();
  }

  reset() {
    this.sentences.clear();
  }
}
