export type RecorderErrorCode = "denied" | "no_mic" | "unsupported" | "failed";
export class RecorderError extends Error {
  constructor(readonly code: RecorderErrorCode) {
    super(code);
  }
}

export const MAX_SECONDS = 170;
const TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];

export interface Recording {
  readonly analyser: AnalyserNode;
  pause(): void;
  resume(): void;
  /** Ends the recording and returns it. The microphone is off by the time this resolves. */
  stop(): Promise<Blob>;
  /** Ends the recording and throws it away. */
  cancel(): void;
}

export const canRecord = () =>
  typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";

export async function startRecording(bitrate: number): Promise<Recording> {
  if (!canRecord()) throw new RecorderError("unsupported");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    throw new RecorderError(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" ? "no_mic" : "failed");
  }
  const release = () => stream.getTracks().forEach((t) => t.stop());
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: bitrate });
    let chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.start(1000);
    const end = () => {
      release();
      void context.close().catch(() => undefined);
    };
    return {
      analyser,
      pause: () => recorder.state === "recording" && recorder.pause(),
      resume: () => recorder.state === "paused" && recorder.resume(),
      stop: () =>
        new Promise<Blob>((resolve, reject) => {
          const finish = () => {
            end();
            const blob = new Blob(chunks, { type: recorder.mimeType });
            chunks = [];
            resolve(blob);
          };
          if (recorder.state === "inactive") return finish();
          recorder.onstop = finish;
          recorder.onerror = () => {
            end();
            reject(new RecorderError("failed"));
          };
          recorder.stop();
        }),
      cancel: () => {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        if (recorder.state !== "inactive") recorder.stop();
        chunks = [];
        end();
      },
    };
  } catch {
    release();
    throw new RecorderError("failed");
  }
}
