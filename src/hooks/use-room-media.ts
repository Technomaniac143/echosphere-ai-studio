import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createAvatarSession,
  getRoomMedia,
  startAnswerTranscription,
  stopAnswerTranscription,
} from "@/lib/api/media.functions";
import { AvatarStage, type AvatarState, type SpeakResult } from "@/lib/media/avatar";
import { CaptionAccumulator } from "@/lib/media/captions";
import { joinRtc, type DeviceState, type RtcRoom } from "@/lib/media/rtc";
import type { PersonaId } from "@/lib/personas";
import type { Listener } from "@/lib/speech";
import type { RoomMedia, TranscriptionAgent } from "@/lib/types";

export const AVATAR_VIDEO_ID = "echosphere-avatar-video";

type Dictation = { onText: (text: string) => void; onError: (message: string) => void };

export type RoomMediaState = {
  /** The room has an avatar stage to show (config allows it and it has not failed for good). */
  avatarEnabled: boolean;
  avatar: AvatarState;
  /** The candidate's camera tile is part of the room. */
  rtcEnabled: boolean;
  camera: DeviceState;
  mic: DeviceState;
  /** Answers can be dictated through Agora speech-to-text. */
  transcription: boolean;
  /** The media config has loaded. */
  ready: boolean;
};

/**
 * Live media for the interview room. Nothing here is required: every method
 * reports when it cannot help so the room falls back to browser speech, and
 * nothing is started until the candidate starts the interview.
 */
export function useRoomMedia(interviewId: string) {
  const fetchMedia = useServerFn(getRoomMedia);
  const mintAvatar = useServerFn(createAvatarSession);
  const startStt = useServerFn(startAnswerTranscription);
  const stopStt = useServerFn(stopAnswerTranscription);

  const [config, setConfig] = useState<RoomMedia | null>(null);
  const [avatar, setAvatar] = useState<AvatarState>({ status: "off", key: null });
  const [camera, setCamera] = useState<DeviceState>("off");
  const [mic, setMic] = useState<DeviceState>("off");
  const [transcription, setTranscription] = useState(false);

  const selfViewRef = useRef<HTMLDivElement | null>(null);
  const configPromise = useRef<Promise<RoomMedia | null> | null>(null);
  const rtc = useRef<RtcRoom | null>(null);
  const agent = useRef<TranscriptionAgent | null>(null);
  const dictation = useRef<Dictation | null>(null);
  const captions = useRef(new CaptionAccumulator());
  const closed = useRef(false);
  const joining = useRef(false);

  const mintRef = useRef(mintAvatar);
  mintRef.current = mintAvatar;
  const [stage] = useState(
    () =>
      new AvatarStage(
        AVATAR_VIDEO_ID,
        (persona: PersonaId) => mintRef.current({ data: { interviewId, persona } }),
        setAvatar,
      ),
  );

  const startTranscription = useCallback(
    async (room: RtcRoom) => {
      try {
        const started = await startStt({ data: { interviewId, uid: room.uid } });
        if (closed.current) {
          void stopStt({ data: { interviewId, agentId: started.agentId } }).catch(() => undefined);
          return;
        }
        agent.current = started;
        setTranscription(true);
      } catch {
        // Not enabled for the Agora project, or busy: browser speech covers answers.
      }
    },
    [interviewId, startStt, stopStt],
  );

  /** Fetches which media the room can use. No device is touched yet. */
  const prepare = useCallback((): Promise<RoomMedia | null> => {
    configPromise.current ??= fetchMedia({ data: { interviewId } }).then(
      (media) => {
        if (media.avatar) stage.setMode(media.avatar);
        setConfig(media);
        return media;
      },
      () => null,
    );
    return configPromise.current;
  }, [fetchMedia, interviewId, stage]);

  useEffect(() => {
    void prepare();
  }, [prepare]);

  /**
   * Joins the RTC channel with the candidate's camera and microphone. Called
   * from the Start click so permission prompts follow a user action, and so
   * the browser lets the avatar's audio play. Safe to call twice.
   */
  const connect = useCallback(() => {
    if (joining.current) return;
    joining.current = true;
    void prepare().then((media) => {
      if (!media?.rtc || closed.current) return;
      return joinRtc(media.rtc, {
        selfView: () => selfViewRef.current,
        onCamera: setCamera,
        onMic: setMic,
        captionUid: () => agent.current?.botUid ?? null,
        onCaption: (caption) => {
          const handler = dictation.current;
          if (handler) handler.onText(captions.current.add(caption));
        },
      })
        .then(async (room) => {
          if (closed.current) return room.leave();
          rtc.current = room;
          if (media.transcription) await startTranscription(room);
        })
        .catch((e: unknown) => {
          console.warn("[rtc] could not join the room", e);
          setCamera("error");
          // Voice answers still work through the browser's own recogniser.
          setMic("off");
        });
    });
  }, [prepare, startTranscription]);

  /** Has the panelist's avatar speak the text. "unavailable" means: use browser speech. */
  const speak = useCallback(
    async (persona: PersonaId, text: string): Promise<SpeakResult> => {
      const media = await (configPromise.current ?? Promise.resolve(null));
      if (!media?.avatar || closed.current) return "unavailable";
      return stage.speak(persona, text);
    },
    [stage],
  );

  const interrupt = useCallback(() => stage.interrupt(), [stage]);

  /** Starts dictating an answer through Agora speech-to-text, or returns null. */
  const dictate = useCallback((handler: Dictation): Listener | null => {
    const room = rtc.current;
    if (!room || !agent.current) return null;
    captions.current.reset();
    dictation.current = handler;
    void room.setMicLive(true);
    return {
      stop: () => {
        if (dictation.current === handler) dictation.current = null;
        void room.setMicLive(false);
      },
    };
  }, []);

  const setCameraOn = useCallback((on: boolean) => {
    void rtc.current?.setCameraOn(on);
  }, []);

  /** Leaves the room: closes the avatar session, the channel and speech-to-text. */
  const leave = useCallback(async () => {
    if (closed.current) return;
    closed.current = true;
    dictation.current = null;
    const room = rtc.current;
    const running = agent.current;
    rtc.current = null;
    agent.current = null;
    setTranscription(false);
    await Promise.all([
      stage.stop(),
      room?.leave(),
      running
        ? stopStt({ data: { interviewId, agentId: running.agentId } }).catch(() => undefined)
        : undefined,
    ]);
  }, [interviewId, stage, stopStt]);

  useEffect(() => {
    closed.current = false;
    return () => {
      void leave();
    };
  }, [leave]);

  const state: RoomMediaState = {
    avatarEnabled: !!config?.avatar && avatar.status !== "unavailable",
    avatar,
    rtcEnabled: !!config?.rtc,
    camera,
    mic,
    transcription,
    ready: config !== null,
  };

  return { state, selfViewRef, connect, speak, interrupt, dictate, setCameraOn, leave };
}
