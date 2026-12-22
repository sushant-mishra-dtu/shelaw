"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { analyze, ApiError, transcribe, translate, type AnalyzeResponse, type TranslateResponse } from "./api";
import { LANGUAGES, languageOf } from "./languages";
import { quality } from "./network";
import { enqueue, read, remove, waiting } from "./queue";
import { MAX_SECONDS, RecorderError, startRecording, type Recording } from "./recorder";
import { sanitizeAudio } from "./sanitizeAudio";
import { hideName, sanitizeText } from "./sanitizeText";
import { stringsFor } from "./strings";
import { Waveform } from "./Waveform";
import { dictate, hasWebSpeech, type Dictation } from "./webSpeech";

export interface VoiceResult {
  /** What she said or typed, in her language, with names and numbers hidden. */
  transcript: string;
  language: string;
  text_en: string;
  translation: TranslateResponse;
  analysis: AnalyzeResponse;
}

type Step = "start" | "recording" | "paused" | "cleaning" | "transcribing" | "review" | "working";
type Notice = "denied" | "noMic" | "noText" | "offlineSaved" | "offlineText";

const PRIMARY = "min-h-12 rounded-full bg-teal-800 px-6 text-base font-semibold text-white disabled:bg-stone-400";
const SECONDARY = "min-h-12 rounded-full border border-stone-500 bg-white px-6 text-base font-semibold text-stone-900";

export function VoiceCapture({ onComplete, initialLanguage = "hi" }: { onComplete: (result: VoiceResult) => void; initialLanguage?: string }) {
  const [language, setLanguage] = useState(initialLanguage);
  const [step, setStep] = useState<Step>("start");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [lowData, setLowData] = useState(false);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [queued, setQueued] = useState(0);
  const [browserSpeech, setBrowserSpeech] = useState<"hidden" | "offered" | "ask" | "listening">("hidden");
  const live = useRef<Recording | null>(null);
  const dictation = useRef<Dictation | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  const idle = useRef(true);
  const id = useId();
  const { t, lang } = stringsFor(language);
  const spoken = languageOf(language);

  useEffect(
    () => () => {
      // Also runs when the app locks itself over this screen. Typed words stay, a running recording does not.
      if (live.current) {
        live.current.cancel();
        live.current = null;
        setRecording(null);
        setStep("start");
      }
      dictation.current?.stop();
    },
    [],
  );
  useEffect(() => {
    idle.current = step === "start";
    if (step === "review") heading.current?.focus();
  }, [step]);

  const showReview = useCallback((words: string) => {
    setText((before) => sanitizeText([before.trim(), words.trim()].filter(Boolean).join(" ")).text);
    setStep("review");
  }, []);

  /** Sends one cleaned recording. Returns false when it could not be reached and should wait. */
  const send = useCallback(
    async (blob: Blob, fileName: string, spokenIn: string): Promise<boolean> => {
      setStep("transcribing");
      try {
        const reply = await transcribe({ blob, fileName }, spokenIn);
        if (reply.transcript.trim()) {
          setNotice(null);
          showReview(reply.transcript);
        } else {
          setNotice("noText");
          setBrowserSpeech(hasWebSpeech() ? "offered" : "hidden");
          setStep("review");
        }
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.network) return false;
        setNotice("noText");
        setBrowserSpeech(hasWebSpeech() ? "offered" : "hidden");
        setStep("review");
        return true;
      }
    },
    [showReview],
  );

  const retryQueue = useCallback(async () => {
    // Never interrupts her while she is speaking or typing.
    if (sending.current || !idle.current) return;
    sending.current = true;
    try {
      const rows = await waiting();
      setQueued(rows.length);
      if (!navigator.onLine) return;
      for (const row of rows) {
        const clip = await read(row.id);
        if (!clip) continue;
        setLanguage(clip.language);
        if (!(await send(clip.blob, `${crypto.randomUUID()}.${clip.blob.type.includes("ogg") ? "ogg" : "wav"}`, clip.language))) {
          setStep("start");
          setNotice("offlineSaved");
          return;
        }
        await remove(row.id);
        setQueued((n) => Math.max(0, n - 1));
      }
    } catch {
      // Private windows may block the database. The recording was then never saved.
    } finally {
      sending.current = false;
    }
  }, [send]);

  useEffect(() => {
    // Only shows what is waiting. Sending starts when the phone comes back online or she presses the button.
    waiting()
      .then((rows) => setQueued(rows.length))
      .catch(() => undefined);
    const online = () => void retryQueue();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [retryQueue]);

  async function start() {
    setNotice(null);
    const q = quality(lowData);
    setLowData(q.lowData);
    try {
      const r = await startRecording(q.bitrate);
      live.current = r;
      setRecording(r);
      setSeconds(0);
      setStep("recording");
    } catch (error) {
      setNotice(error instanceof RecorderError && error.code === "denied" ? "denied" : "noMic");
    }
  }

  const finish = useCallback(async () => {
    const r = live.current;
    if (!r) return;
    live.current = null;
    setStep("cleaning");
    try {
      const raw = await r.stop();
      setRecording(null);
      const audio = await sanitizeAudio(raw, quality(lowData).bitrate);
      if (!(await send(audio.blob, audio.fileName, language))) {
        await enqueue(audio.blob, language);
        setQueued((n) => n + 1);
        setNotice("offlineSaved");
        setStep("start");
      }
    } catch {
      setRecording(null);
      setNotice("noText");
      setStep("review");
    }
  }, [language, lowData, send]);

  useEffect(() => {
    if (step !== "recording") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [step]);
  useEffect(() => {
    if (step !== "recording" || seconds < MAX_SECONDS) return;
    const timer = setTimeout(() => void finish(), 0);
    return () => clearTimeout(timer);
  }, [seconds, step, finish]);

  function discard() {
    live.current?.cancel();
    live.current = null;
    setRecording(null);
    setStep("start");
  }

  async function deleteQueued() {
    for (const row of await waiting()) await remove(row.id);
    setQueued(0);
    setNotice(null);
  }

  function startOver() {
    dictation.current?.stop();
    setText("");
    setName("");
    setNotice(null);
    setBrowserSpeech("hidden");
    setStep("start");
  }

  async function listenInBrowser(consented: boolean) {
    try {
      dictation.current = await dictate(spoken.tag, consented, {
        onText: showReview,
        onEnd: (problem) => {
          dictation.current = null;
          setBrowserSpeech("offered");
          if (problem && problem !== "aborted" && problem !== "no-speech") setNotice("noText");
        },
      });
      setNotice(null);
      setBrowserSpeech("listening");
    } catch (error) {
      setBrowserSpeech(error instanceof Error && error.message === "consent_needed" ? "ask" : "hidden");
    }
  }

  async function proceed() {
    dictation.current?.stop();
    const clean = sanitizeText(text).text.trim();
    if (!clean) return;
    setText(clean);
    setNotice(null);
    setStep("working");
    try {
      const translation = await translate(clean, language, "en");
      const analysis = await analyze(translation.text, clean, language);
      setStep("review");
      onComplete({ transcript: clean, language, text_en: translation.text, translation, analysis });
    } catch {
      setNotice("offlineText");
      setStep("review");
    }
  }

  const busy = step === "cleaning" || step === "transcribing" || step === "working";
  const status = step === "cleaning" ? t.cleaning : step === "transcribing" ? t.transcribing : step === "working" ? t.working : "";
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <section lang={lang} className="space-y-5">
      <p className="text-lg">{t.calm}</p>

      {step === "start" ? (
        <div className="space-y-5">
          <div>
            <label htmlFor={`${id}-lang`} className="mb-1 block font-semibold">
              {t.chooseLanguage}
            </label>
            <select
              id={`${id}-lang`}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-stone-500 bg-white px-3 text-base"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} lang={l.code}>
                  {l.native === l.name ? l.name : `${l.native} (${l.name})`}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => void start()}
              aria-describedby={`${id}-notice`}
              className="flex size-36 flex-col items-center justify-center gap-2 rounded-full bg-teal-800 text-lg font-semibold text-white"
            >
              <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
              {t.record}
            </button>
            <button type="button" onClick={() => (setNotice(null), setStep("review"))} className={SECONDARY}>
              {t.type}
            </button>
          </div>
          <p id={`${id}-notice`} className="text-sm text-stone-700">
            {t.voiceNotice}
          </p>
          <label lang="en" className="flex min-h-12 items-center gap-3 text-base">
            <input type="checkbox" checked={lowData} onChange={(e) => setLowData(e.target.checked)} className="size-5 accent-teal-800" />
            Use less data
          </label>
          {queued > 0 ? (
            <div lang="en" className="rounded-xl bg-stone-200 p-3 text-sm">
              <p>
                {queued === 1 ? "1 recording is waiting on this phone, locked." : `${queued} recordings are waiting on this phone, locked.`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => void retryQueue()} className={SECONDARY}>
                  Send now
                </button>
                <button type="button" onClick={() => void deleteQueued()} className={SECONDARY}>
                  Delete
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {(step === "recording" || step === "paused") && recording ? (
        <div className="space-y-4 rounded-2xl border border-stone-300 bg-white p-4">
          <p role="status" className="font-semibold">
            {step === "paused" ? t.paused : t.recording}
          </p>
          <Waveform analyser={recording.analyser} still={lowData || step === "paused"} />
          <p className="text-center text-2xl tabular-nums" aria-hidden="true">
            {clock}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void finish()} className={PRIMARY}>
              {t.finish}
            </button>
            <button
              type="button"
              onClick={() => {
                if (step === "paused") recording.resume();
                else recording.pause();
                setStep(step === "paused" ? "recording" : "paused");
              }}
              className={SECONDARY}
            >
              {step === "paused" ? t.resume : t.pause}
            </button>
            <button type="button" onClick={discard} className={SECONDARY}>
              {t.discard}
            </button>
          </div>
        </div>
      ) : null}

      <div aria-live="polite">
        {busy ? <p className="rounded-xl bg-stone-200 p-3">{status}</p> : null}
        {notice ? (
          <p role="status" className="rounded-xl bg-amber-100 p-3 text-amber-950">
            {t[notice]}
          </p>
        ) : null}
      </div>

      {step === "review" ? (
        <div className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-bold outline-none">
            {t.review}
          </h2>
          <p id={`${id}-help`} className="text-sm text-stone-700">
            {t.reviewHelp}
          </p>
          <textarea
            aria-label={t.review}
            aria-describedby={`${id}-help`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            lang={language}
            dir={spoken.dir}
            rows={7}
            maxLength={4000}
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-2xl border border-stone-500 bg-white p-3 text-base"
          />
          {browserSpeech === "offered" ? (
            <button type="button" onClick={() => void listenInBrowser(false)} className={SECONDARY}>
              {t.record}
            </button>
          ) : null}
          {browserSpeech === "ask" ? (
            <div lang="en" className="rounded-xl border border-stone-400 bg-white p-3">
              <p>
                Our service could not hear this, but your browser can try. Some browsers send your voice to the company that makes them, such as
                Google or Apple. We cannot remove hidden details from it or control what they keep.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void listenInBrowser(true)} className={PRIMARY}>
                  Use my browser
                </button>
                <button type="button" onClick={() => setBrowserSpeech("hidden")} className={SECONDARY}>
                  No, I will type
                </button>
              </div>
            </div>
          ) : null}
          {browserSpeech === "listening" ? (
            <p role="status" className="flex items-center gap-3">
              {t.recording}
              <button type="button" onClick={() => dictation.current?.stop()} className={SECONDARY}>
                {t.stop}
              </button>
            </p>
          ) : null}
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setText(hideName(text, name));
              setName("");
            }}
          >
            <div className="grow">
              <label htmlFor={`${id}-name`} className="mb-1 block text-sm font-semibold">
                {t.hideName}
              </label>
              <input
                id={`${id}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                className="min-h-12 w-full rounded-xl border border-stone-500 bg-white px-3"
              />
            </div>
            <button type="submit" disabled={name.trim().length < 2} className={`${SECONDARY} disabled:text-stone-400`}>
              {t.hide}
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void proceed()} disabled={!text.trim()} className={PRIMARY}>
              {t.proceed}
            </button>
            <button type="button" onClick={startOver} className={SECONDARY}>
              {t.startOver}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
