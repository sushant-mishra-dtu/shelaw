"use client";

import { useId, type ChangeEvent } from "react";
import type { DirField, Lang, Source } from "../content/types";
import { SourceBadge } from "../shared/Sources";

const FIELD =
  "mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const CHECKBOX =
  "mt-0.5 h-5 w-5 shrink-0 accent-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";

export function DirFieldControl({
  field,
  value,
  lang,
  sources,
  onChange,
}: {
  field: DirField;
  value: string | string[];
  lang: Lang;
  sources: Record<string, Source>;
  onChange(value: string | string[]): void;
}) {
  const id = useId();
  const label = field.label[lang];
  const hint = field.hint?.[lang];
  const describedBy = hint ? `${id}-hint` : undefined;

  if (field.type === "checklist") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset className="space-y-2" aria-describedby={describedBy}>
        <legend className="text-base font-semibold text-stone-900">{label}</legend>
        {hint ? (
          <p id={`${id}-hint`} className="text-sm leading-relaxed text-stone-700">
            {hint}
          </p>
        ) : null}
        <ul className="space-y-2">
          {(field.options ?? []).map((option) => {
            const optionId = `${id}-${option.id}`;
            const checked = selected.includes(option.id);
            return (
              <li
                key={option.id}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
              >
                <label
                  htmlFor={optionId}
                  className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed text-stone-900"
                >
                  <input
                    id={optionId}
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => {
                      if (event.target.checked) {
                        onChange(checked ? selected : [...selected, option.id]);
                      } else {
                        onChange(selected.filter((item) => item !== option.id));
                      }
                    }}
                    className={CHECKBOX}
                  />
                  <span>{option.label[lang]}</span>
                </label>
                {option.source ? (
                  <div className="mt-1 pl-8">
                    <SourceBadge sourceKey={option.source} sources={sources} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </fieldset>
    );
  }

  const textValue = typeof value === "string" ? value : "";
  const common = {
    id,
    value: textValue,
    "aria-describedby": describedBy,
    className: FIELD,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(event.target.value),
  };

  return (
    <div>
      <label htmlFor={id} className="block text-base font-semibold text-stone-900">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm leading-relaxed text-stone-700">
          {hint}
        </p>
      ) : null}
      {field.type === "textarea" ? (
        <textarea {...common} rows={4} />
      ) : (
        <input
          {...common}
          type={field.type}
          inputMode={
            field.type === "number"
              ? "numeric"
              : field.type === "tel"
                ? "tel"
                : undefined
          }
          autoComplete="off"
        />
      )}
    </div>
  );
}
