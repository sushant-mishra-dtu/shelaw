"use client";

import { useState, type FormEvent } from "react";
import { trySecret } from "./secret";

interface Note {
  id: string;
  text: string;
}
const KEY = "app.notes";

function load(): Note[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Note[] | null;
    if (Array.isArray(saved)) return saved;
  } catch {
    // Unreadable notes start again as an empty list.
  }
  return [{ id: "1", text: "Shopping\nMilk, rice, onions, soap" }];
}

/** Everyday notes, stored as plain text. The search box is the way in: the passcode, then Enter. */
export function Notes() {
  const [notes, setNotes] = useState<Note[]>(load);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  function save(next: Note[]) {
    setNotes(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }
  async function search(e: FormEvent) {
    e.preventDefault();
    if (await trySecret(query)) setQuery("");
  }
  const current = notes.find((n) => n.id === open);
  const shown = notes.filter((n) => n.text.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-amber-50 p-4 text-stone-900">
      <h1 className="mb-3 text-3xl font-bold">Notes</h1>
      {current ? (
        <div className="space-y-3">
          <textarea
            aria-label="Note"
            autoFocus
            rows={12}
            value={current.text}
            onChange={(e) => save(notes.map((n) => (n.id === current.id ? { ...n, text: e.target.value } : n)))}
            className="w-full rounded-xl border border-amber-300 bg-white p-3"
          />
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(null)} className="min-h-11 rounded-full bg-amber-800 px-5 font-semibold text-white">
              Done
            </button>
            <button
              type="button"
              onClick={() => {
                save(notes.filter((n) => n.id !== current.id));
                setOpen(null);
              }}
              className="min-h-11 rounded-full border border-amber-800 px-5 font-semibold"
            >
              Delete
            </button>
          </div>
        </div>
      ) : (
        <>
          <form onSubmit={(e) => void search(e)} role="search">
            <input
              type="search"
              aria-label="Search notes"
              placeholder="Search"
              autoComplete="off"
              autoCapitalize="none"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="mb-3 min-h-12 w-full rounded-xl border border-amber-300 bg-white px-3"
            />
          </form>
          <ul className="space-y-2">
            {shown.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => setOpen(n.id)} className="w-full rounded-xl bg-white p-3 text-left">
                  <span className="block font-semibold">{n.text.split("\n")[0] || "New note"}</span>
                  <span className="block truncate text-sm text-stone-600">{n.text.split("\n").slice(1).join(" ")}</span>
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 ? <p className="py-6 text-center text-stone-600">No notes</p> : null}
          <button
            type="button"
            onClick={() => {
              const id = crypto.randomUUID();
              save([{ id, text: "" }, ...notes]);
              setQuery("");
              setOpen(id);
            }}
            className="mt-4 min-h-12 rounded-full bg-amber-800 px-6 font-semibold text-white"
          >
            New note
          </button>
        </>
      )}
    </main>
  );
}
