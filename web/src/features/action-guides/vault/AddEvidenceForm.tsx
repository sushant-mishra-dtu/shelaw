"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import type { Lang } from "../content/types";
import {
  VAULT_ERROR_MESSAGES,
  VAULT_LABELS as L,
  pickText,
} from "./labels";
import {
  VAULT_LIMITS,
  charLength,
  formatBytes,
  type NewEvidenceInput,
  type VaultErrorCode,
} from "./model";

type FormKind = NewEvidenceInput["kind"];
type FormError = VaultErrorCode | "acknowledge";

const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-teal-800 px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const FIELD =
  "mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const KIND =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-800";

const KINDS: readonly FormKind[] = ["text", "photo", "document", "audio"];

export function AddEvidenceForm({
  lang,
  acknowledged,
  onAdd,
}: {
  lang: Lang;
  acknowledged: boolean;
  onAdd(input: NewEvidenceInput): Promise<VaultErrorCode | null>;
}) {
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<FormKind>("text");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const [saved, setSaved] = useState(false);

  const t = (textValue: (typeof L)[keyof typeof L]) => pickText(textValue, lang);
  const textBytes = new TextEncoder().encode(text).byteLength;

  function changeKind(next: FormKind) {
    if (saving) return;
    setKind(next);
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setError(null);
    setSaved(false);
  }

  function kindText(value: FormKind): string {
    if (value === "text") return t(L.kindText);
    if (value === "photo") return t(L.kindPhoto);
    if (value === "document") return t(L.kindDocument);
    return t(L.kindAudio);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaved(false);
    if (!acknowledged) {
      setError("acknowledge");
      return;
    }

    let input: NewEvidenceInput;
    if (kind === "text") {
      input = {
        kind,
        title,
        ...(note.trim() ? { note } : {}),
        text,
      };
    } else {
      if (!file) {
        setError("empty_file");
        return;
      }
      input = {
        kind,
        title,
        ...(note.trim() ? { note } : {}),
        file,
      };
    }

    setError(null);
    setSaving(true);
    const code = await onAdd(input);
    setSaving(false);
    if (code) {
      setError(code);
      return;
    }

    setTitle("");
    setNote("");
    setText("");
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
    setSaved(true);
  }

  const titleLength = charLength(title);
  const noteLength = charLength(note);
  const fileHint =
    kind === "photo"
      ? t(L.photoHint)
      : kind === "document"
        ? t(L.documentHint)
        : t(L.audioHint);
  const fileLabel =
    kind === "photo"
      ? t(L.choosePhoto)
      : kind === "document"
        ? t(L.chooseDocument)
        : t(L.chooseAudio);
  const fileAccept =
    kind === "photo"
      ? "image/jpeg,image/png,image/webp,image/gif"
      : kind === "audio"
        ? "audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/flac,audio/webm,audio/aac,.mp3,.m4a,.wav,.ogg,.flac,.webm,.aac"
        : undefined;

  return (
    <section className="rounded-2xl border border-stone-300 bg-white p-4" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="text-xl font-bold">
        {t(L.addHeading)}
      </h2>

      <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-4" noValidate>
        <fieldset disabled={saving}>
          <legend className="text-sm font-semibold text-stone-800">{t(L.typeLegend)}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {KINDS.map((value) => (
              <label
                key={value}
                className={`${KIND} ${
                  kind === value
                    ? "border-teal-800 bg-teal-50 text-teal-950"
                    : "border-stone-300 bg-white text-stone-800"
                }`}
              >
                <input
                  type="radio"
                  name={`${id}-kind`}
                  value={value}
                  checked={kind === value}
                  onChange={() => changeKind(value)}
                  className="accent-teal-800"
                />
                <span>{kindText(value)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset disabled={saving} className="space-y-4">
          <div>
            <label htmlFor={`${id}-title`} className="text-sm font-semibold text-stone-800">
              {t(L.titleLabel)}
            </label>
            <input
              id={`${id}-title`}
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setSaved(false);
              }}
              maxLength={VAULT_LIMITS.maxTitleChars * 2}
              aria-describedby={`${id}-title-count`}
              className={FIELD}
              dir="auto"
            />
            <p id={`${id}-title-count`} className="mt-1 text-xs text-stone-600">
              {titleLength} / {VAULT_LIMITS.maxTitleChars} {t(L.characterCount)}
            </p>
          </div>

          <div>
            <label htmlFor={`${id}-note`} className="text-sm font-semibold text-stone-800">
              {t(L.noteLabel)}
            </label>
            <textarea
              id={`${id}-note`}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setSaved(false);
              }}
              rows={2}
              aria-describedby={`${id}-note-count`}
              className={FIELD}
              dir="auto"
            />
            <p id={`${id}-note-count`} className="mt-1 text-xs text-stone-600">
              {noteLength} / {VAULT_LIMITS.maxNoteChars} {t(L.characterCount)}
            </p>
          </div>

          {kind === "text" ? (
            <div>
              <label htmlFor={`${id}-text`} className="text-sm font-semibold text-stone-800">
                {t(L.textLabel)}
              </label>
              <textarea
                id={`${id}-text`}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setSaved(false);
                }}
                rows={6}
                aria-describedby={`${id}-text-hint`}
                className={FIELD}
                dir="auto"
              />
              <p id={`${id}-text-hint`} className="mt-1 text-xs text-stone-600">
                {t(L.textHint)} {formatBytes(textBytes)} / {formatBytes(VAULT_LIMITS.maxTextBytes)}
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor={`${id}-file`} className="text-sm font-semibold text-stone-800">
                {fileLabel}
              </label>
              <input
                ref={fileInput}
                id={`${id}-file`}
                type="file"
                accept={fileAccept}
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setError(null);
                  setSaved(false);
                }}
                aria-describedby={`${id}-file-hint`}
                className="mt-1 block min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base file:mr-3 file:rounded-full file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:font-semibold file:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
              />
              <p id={`${id}-file-hint`} className="mt-1 text-xs leading-relaxed text-stone-600">
                {fileHint}
              </p>
              <p className="mt-1 break-words text-xs text-stone-700" aria-live="polite">
                {file
                  ? `${t(L.selectedFile)}: ${file.name} (${formatBytes(file.size)})`
                  : t(L.noFileSelected)}
              </p>
            </div>
          )}
        </fieldset>

        {error ? (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
            {error === "acknowledge"
              ? t(L.acknowledgeRequired)
              : pickText(VAULT_ERROR_MESSAGES[error], lang)}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving || !acknowledged} className={PRIMARY}>
            {saving ? t(L.saving) : t(L.save)}
          </button>
          {!acknowledged ? (
            <p className="text-sm text-stone-700">{t(L.acknowledgeRequired)}</p>
          ) : null}
        </div>
        <p role="status" className="text-sm font-semibold text-teal-900">
          {saved ? t(L.saved) : ""}
        </p>
      </form>
    </section>
  );
}
