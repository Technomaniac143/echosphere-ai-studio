/**
 * The candidate's side of the room over Agora RTC: camera self-view and
 * microphone published to the interview's channel, plus the speech-to-text
 * captions Agora pushes back as data-stream messages.
 * The SDK is imported lazily because it touches `window` when loaded.
 */
import type {
  IAgoraRTCClient,
  ICameraVideoTrack,
  IMicrophoneAudioTrack,
  UID,
} from "agora-rtc-sdk-ng";
import type { RoomMedia } from "@/lib/types";
import { decodeCaption, type Caption } from "./captions";

const JOIN_TIMEOUT_MS = 15_000;

/** Permission/device state shown on the self-view tile. */
export type DeviceState = "off" | "pending" | "on" | "blocked" | "missing" | "error";

export type RtcRoom = {
  uid: number;
  /** The microphone is published muted; unmute it while the candidate answers. */
  setMicLive: (live: boolean) => Promise<void>;
  setCameraOn: (on: boolean) => Promise<void>;
  leave: () => Promise<void>;
};

type Handlers = {
  /** Element that shows the candidate's own camera (mirrored). */
  selfView: () => HTMLElement | null;
  onCamera: (state: DeviceState) => void;
  onMic: (state: DeviceState) => void;
  onCaption: (caption: Caption) => void;
  /** uid of the speech-to-text bot whose messages are captions. */
  captionUid: () => number | null;
};

/** Maps an Agora/WebRTC device error to a permission state. */
export function deviceErrorState(error: unknown): DeviceState {
  const code = (error as { code?: string } | null)?.code ?? "";
  const name = (error as { name?: string } | null)?.name ?? "";
  if (code === "PERMISSION_DENIED" || name === "NotAllowedError") return "blocked";
  if (code === "DEVICE_NOT_FOUND" || name === "NotFoundError") return "missing";
  return "error";
}

export async function joinRtc(
  info: NonNullable<RoomMedia["rtc"]>,
  handlers: Handlers,
): Promise<RtcRoom> {
  const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
  AgoraRTC.setLogLevel(3); // warnings and errors only
  AgoraRTC.disableLogUpload();

  const client: IAgoraRTCClient = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
  client.on("stream-message", (uid: UID, payload: Uint8Array) => {
    if (Number(uid) !== handlers.captionUid()) return;
    void decodeCaption(payload).then((caption) => {
      if (caption && caption.uid === info.uid) handlers.onCaption(caption);
    });
  });

  handlers.onCamera("pending");
  handlers.onMic("pending");
  // Agora retries a blocked network for a long time; give up and fall back sooner.
  const joined = client.join(info.appId, info.channel, info.token, info.uid);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      joined,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("join timed out")), JOIN_TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    client.removeAllListeners();
    void client.leave().catch(() => undefined);
    throw e;
  } finally {
    clearTimeout(timer);
  }

  let camera: ICameraVideoTrack | null = null;
  let mic: IMicrophoneAudioTrack | null = null;

  // Camera and microphone are requested separately so one refusal never blocks the other.
  try {
    mic = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
    await mic.setMuted(true);
    await client.publish(mic);
    handlers.onMic("on");
  } catch (e) {
    handlers.onMic(deviceErrorState(e));
  }

  async function startCamera() {
    handlers.onCamera("pending");
    try {
      camera = await AgoraRTC.createCameraVideoTrack({ encoderConfig: "360p_7" });
      const el = handlers.selfView();
      if (el) camera.play(el, { mirror: true, fit: "cover" });
      await client.publish(camera);
      handlers.onCamera("on");
    } catch (e) {
      camera?.close();
      camera = null;
      handlers.onCamera(deviceErrorState(e));
    }
  }
  await startCamera();

  return {
    uid: info.uid,
    async setMicLive(live) {
      await mic?.setMuted(!live).catch(() => undefined);
    },
    async setCameraOn(on) {
      if (on && !camera) return startCamera();
      if (!on && camera) {
        const track = camera;
        camera = null;
        await client.unpublish(track).catch(() => undefined);
        track.close();
        handlers.onCamera("off");
      }
    },
    async leave() {
      camera?.close();
      mic?.close();
      camera = null;
      mic = null;
      client.removeAllListeners();
      await client.leave().catch(() => undefined);
    },
  };
}
