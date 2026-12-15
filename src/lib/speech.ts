/**
 * Browser voice layer: speech synthesis for the panel, speech recognition for
 * the candidate. Both are free and run on-device or via the browser vendor.
 * Recognition is available in Chromium browsers (Chrome, Edge); everything
 * degrades to typing when it is not.
 */
import type { Persona } from "./personas";

// Minimal typings for the (still prefixed) Web Speech recognition API.
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function speechSupport() {
  return {
    speak: typeof window !== "undefined" && "speechSynthesis" in window,
    listen: !!recognitionCtor(),
  };
}

// ---------------------------------------------------------------------------
// Speaking
// ---------------------------------------------------------------------------

const FEMALE_HINTS =
  /female|woman|samantha|victoria|karen|moira|tessa|zira|aria|jenny|libby|sonia|google uk english female|google us english/i;
const MALE_HINTS = /male|man|daniel|alex|fred|david|guy|ryan|george|mark|google uk english male/i;

function englishVoices(): SpeechSynthesisVoice[] {
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
}

function pickVoice(persona: Persona): SpeechSynthesisVoice | undefined {
  const voices = englishVoices();
  if (voices.length === 0) return undefined;
  const wanted = persona.voice.prefer === "female" ? FEMALE_HINTS : MALE_HINTS;
  const matches = voices.filter(
    (v) => wanted.test(v.name) && !(persona.voice.prefer === "male" && /female/i.test(v.name)),
  );
  const pool = matches.length > 0 ? matches : voices;
  // Spread personas across the pool so two of the same gender still differ.
  const index = persona.name.length % pool.length;
  return pool[index];
}

/** Resolves once the browser has loaded its voice list (Chrome loads it async). */
export function voicesReady(): Promise<void> {
  if (!speechSupport().speak) return Promise.resolve();
  if (window.speechSynthesis.getVoices().length > 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => resolve();
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

let session = 0;

/**
 * Speaks text in the persona's voice. Long text is split into sentences
 * because Chrome silently stops utterances after ~15 seconds.
 * Resolves when speech ends or is cancelled.
 */
export async function speak(text: string, persona: Persona): Promise<void> {
  if (!speechSupport().speak || !text.trim()) return;
  await voicesReady();
  const synth = window.speechSynthesis;
  synth.cancel();
  const mine = ++session;
  const voice = pickVoice(persona);
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];

  for (const sentence of sentences) {
    if (mine !== session) return;
    await new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(sentence.trim());
      if (voice) utterance.voice = voice;
      utterance.pitch = persona.voice.pitch;
      utterance.rate = persona.voice.rate;
      // Some engines never fire `end`; never let that stall the interview.
      const words = sentence.split(/\s+/).length;
      const timer = setTimeout(resolve, 1500 + words * 450);
      const finish = () => {
        clearTimeout(timer);
        resolve();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      synth.speak(utterance);
    });
  }
}

export function stopSpeaking() {
  session++;
  if (speechSupport().speak) window.speechSynthesis.cancel();
}

// ---------------------------------------------------------------------------
// Listening
// ---------------------------------------------------------------------------

export type Listener = { stop: () => void };

/**
 * Starts continuous dictation. `onText` receives the full text heard so far
 * (final + interim) every time it changes. Recognition restarts itself after
 * browser-imposed pauses until `stop()` is called.
 */
export function listen({
  onText,
  onError,
}: {
  onText: (text: string) => void;
  onError: (message: string) => void;
}): Listener | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;

  let stopped = false;
  let finalText = "";
  const recognition = new Ctor();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]!;
      if (result.isFinal) finalText += `${result[0].transcript.trim()} `;
      else interim += result[0].transcript;
    }
    onText(`${finalText}${interim}`.trim());
  };
  recognition.onerror = (event) => {
    if (event.error === "no-speech" || event.error === "aborted") return;
    stopped = true;
    onError(
      event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Microphone access is blocked. Allow it in your browser, or type your answer."
        : "Voice input stopped working. You can keep going by typing.",
    );
  };
  recognition.onend = () => {
    if (!stopped) {
      try {
        recognition.start();
      } catch {
        /* already restarting */
      }
    }
  };

  recognition.start();
  return {
    stop: () => {
      stopped = true;
      recognition.stop();
    },
  };
}
