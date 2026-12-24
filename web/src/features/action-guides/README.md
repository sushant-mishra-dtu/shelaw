# Action Guides — Stages 1 to 5

This slice provides read-only bilingual guidance, a local-first encrypted evidence vault, a preparation draft for Form I, a police-station discovery and jurisdiction-assistance reference, and a local legal dossier PDF generator:

- `/zero-fir` — uses `content/member3/zero_fir_guide.json`
- `/evidence/checklist` — uses `content/member3/evidence_checklist.json`
- `/evidence/vault` — stores encrypted evidence in this browser only
- `/dir` — prepares a bilingual Domestic Incident Report draft in this browser only
- `/police` — links to official State/UT police portals, NCRB and Delhi Police locators, with jurisdiction guidance and no station directory
- `/dossier` — selects saved DIR answers and vault evidence and prepares an image-only PDF dossier in this browser only

The routes are reachable by direct URL only. Navigation is owned by Member 6.

## Lock behaviour

All routes stay inside the existing global `SafetyRoot`. No Safety, layout, navigation or lock files were changed in these stages. As a result, the pages are inaccessible while the app is locked, like other non-emergency pages.

The vault and DIR draft add their own client-side lock handling on top of that:

- They listen only to the public Safety crypto exports (`hasPasscode`, `isUnlocked`, `onLock`, `onPanic`, `LockedError`, `encryptBytes`, `decryptBytes`, `encryptJson`, `decryptJson` and `Sealed`). They do not access the internal `keyring` object.
- On a lock or panic event, decrypted answers, metadata and viewers are dropped, pending operations are aborted, IndexedDB connections are closed synchronously, and generation tokens prevent older async results from repopulating the screen.
- Safety has no public unlock callback. When `SafetyRoot` hidden `Activity` content becomes visible again after unlock, the screen effect reconnects, rechecks `isUnlocked()` and reloads from storage.
- On panic, the screens close their IndexedDB connections synchronously so Safety's existing wipe can delete `shelaw-evidence` and `shelaw-vault`. Both database names were already included in Safety's known database list; no Safety change was required.
- The dossier screen adds the same lock/panic handling for an in-progress PDF: it cancels the generation run, drops selections and generated Blobs, closes both IndexedDB connections and invalidates stale async results. Cross-tab database connection loss drops selections into a recoverable storage error instead of keeping stale plaintext on screen.
- **Per-tab limitation:** locking applies to this tab. Other open tabs of this app keep their own unlocked state until they lock themselves. Safety's broadcast panic still locks other tabs and closes their connections.

## Legal Dossier PDF (Stage 5)

`/dossier` is a client-only preparation dossier generator. It reads the already-saved encrypted DIR draft through `dirDraft` and the encrypted evidence list/items through `evidenceVault`, without changing storage formats or Safety code. It never calls a backend, AI service, analytics or external network; it uses no upload, and it writes nothing to `localStorage` or `sessionStorage`.

- **Selection and review:** Only non-blank saved DIR answers and saved evidence are listed. Nothing is selected by default. A final review screen lists the exact DIR answers, evidence, relevant canonical source references and the canonical disclaimer before generation; users can go back and change selections. It uses only the saved DIR draft and never invents a timeline or fills unsaved answers.
- **Canonical content and language:** Source references are collected from `dir_form.json` for the chosen fields/options, and the canonical disclaimer plus the user-prepared preparation-only notice are included in the UI and PDF. User-entered text is preserved exactly, including spaces, blank lines and newlines; the canvas wrapping step does not trim or collapse it. The selected interface language controls the interface and fixed PDF labels. Canonical legal text and source metadata are shown as supplied; user answers are reproduced as entered.
- **Evidence handling:** Selected text notes are fully decoded as strict UTF-8 and included. Selected photos are decoded locally and downscaled so the longest edge is at most 1600 px. Documents and audio are details-only appendix entries (type, title, date, size, file name and note); their encrypted content is never decrypted, extracted or embedded. If any selected item is missing, corrupt or unreadable (including invalid UTF-8 or a photo decode failure), generation fails with an error and produces no PDF rather than silently omitting it.
- **PDF format:** Pages are rendered on an A4 portrait canvas with margins, footer disclaimer and page numbers, then encoded as JPEG image XObjects into a minimal client-side PDF 1.4 writer. Text in the PDF is therefore non-selectable and non-searchable, which is an accepted trade-off. The pinned/review copy of the OFL-licensed Noto Sans Devanagari font is bundled under `public/fonts/noto-sans-devanagari.ttf` with its licence `public/fonts/OFL-NotoSansDevanagari.txt`. If the font cannot load, generation fails rather than rendering missing glyphs.
- **Limits (technical, never presented as legal rules):** 60 pages, 20 photos, approximately 1600 px longest photo edge and 32 MiB final PDF. Exceeding a limit fails generation with an explanatory error; content is never silently truncated.
- **Cancellation and cleanup:** Cancellation, lock, panic or unmount cancels synchronously and prevents stale async work from triggering a download. The renderer rejects pending image decode/encode waits promptly, closes image bitmaps, revokes Blob URLs, zeros temporary canvases and zeroes owned page/evidence buffers on completion/failure. These are best-effort memory-cleanup steps only; JavaScript strings cannot be zeroed and the app does not claim guaranteed secure erasure from the device or browser.
- **Download warning:** The browser download creates a separate PDF outside SheLaw's encrypted vault. The UI warns that the downloaded file is not protected by passcode encryption, may remain in Downloads or elsewhere, and cannot be guaranteed to be erasable. The temporary Blob URL is revoked after the download starts on a best-effort basis.
- **Scope:** The Hindi interface/PDF labels in `dossier/labels.ts` are new interface copy and need review by a native Hindi speaker before release. Stage 5 does not change Safety, global navigation/layout, CSP, service worker, storage formats, other members' features or dependencies. `/dossier` is intentionally not added to the service-worker shell cache, and `/dossier` URLs/contents are not cached by it.
- **Tests:** `npm.cmd exec vitest run src/features/action-guides/dossier` covers selection/model rules, DIR/evidence inclusion, details-only documents/audio, missing/corrupt/unreadable evidence, source references and disclaimers, PDF structure/page/file-size limits, cancellation/lock/panic/unmount/stale async handling, renderer wrapping/cleanup, and no plaintext persistence/network calls.

## Police-station discovery and jurisdiction assistance (Stage 4)

`/police` is a coverage-aware reference screen, not a station directory. It does not bundle station records, coordinates or jurisdiction boundaries, does not search for a nearest station and never claims that jurisdiction is confirmed.

- The source registry in `police/sources.ts` links all 28 State police portals and 8 Union Territory police portals, the NCRB Digital Police Citizen Services “Locate Nearest PS” entry, and a dedicated Delhi Police KYPS entry. Each registry record carries the official source name, HTTPS URL, coverage note and checked date (currently 2026-12-24). State/UT links were checked against the Ministry of Home Affairs State and UTs Police list and official police portals; external sites can still change or be offline. When updating a link, check the official source and update its checked date together. Do not add station-level records without separate verification and approval.
- Selecting a State/UT only reveals that State/UT's official portal. The optional city/district/locality field is in-memory context only, capped at 120 characters: it is never searched, ranked, persisted, put in a URL, logged or sent anywhere. Official links contain no user location.
- No station-level data or manually copied station records are included. Every official source card displays its official name, coverage note and checked date. The screen keeps the difference between a nearby police station and official jurisdiction visible, and directs users to confirm jurisdiction with the police station or 112.
- Browser geolocation is disabled: the screen never requests a location permission or calls the Geolocation API. There are no external fetches, APIs, geocoding, maps, analytics or backend. The only actions are `tel:112`, the internal `/zero-fir` link, and official external links opened in a new tab with `noopener noreferrer` and a no-referrer policy.
- In-memory State/UT and locality values are cleared by the clear button and by the public Safety `onLock` and `onPanic` callbacks. The screen does not use Safety internals, storage or cookies, so there is no persisted location data to wipe.
- The Hindi interface copy in `police/labels.ts` and Hindi coverage notes in `police/sources.ts` are new translation copy and need review by a Hindi speaker before release.
- Tests: `npm.cmd exec vitest run src/features/action-guides/police` (source registry validity and provenance, link safety, privacy/no-network/no-storage/no-geolocation, no-coverage states, lock and panic cleanup, Hindi rendering and accessibility).
- Stage 4 adds only the `/police` route and its feature files. It does not add navigation or service-worker shell caching for `/police`.

## DIR preparation draft (Stage 3)

`/dir` renders Member 2's canonical `content/member3/dir_form.json` read-only through the generated copy. It does not rewrite legal wording or add fields, options or requirements. The flow is an overview/context step, one step per content-driven section (one focused step per row for repeatable sections), and an on-screen review with edit links.

- There is no PDF, printing, export, upload, submission, backend or AI call. The screen clearly states that the result is preparation draft only and not an officially filed Domestic Incident Report. Member 2's legal disclaimer, official-form warning and source badges/references are shown with the content.
- Every question is skippable in this UI, with a visible note distinguishing app navigation flexibility from official Form I requirements. Repeatable `respondents`, `children` and `incidents` rows can be added, edited and removed; the final remaining row can be left blank.
- Supported inputs are exactly Member 2's `text`, `textarea`, `number`, `tel` and `checklist` field types. Checklist selections are stored in canonical option order.
- Drafts are saved only when the user selects **Save draft**, moves between steps, adds/removes a repeat row, or jumps from a review edit link. There is no keystroke autosave. Saved, unsaved, saving, clearing and error states are shown. A failed save leaves the current answers on screen so the user can retry; technical failures are reported without silently discarding the draft.
- IndexedDB database `shelaw-vault`, object store `dir-drafts`, holds one fixed record per browser profile: `{ id: "current", format: 1, sealed }`. `sealed` is an authenticated ciphertext envelope from the public Safety `encryptJson` API using context `dir:draft:v1:current`. Decrypted draft contents (field labels, values, answers and row IDs) are not stored in plaintext. The decrypted document shape is `{ schema: 1, contentVersion, updatedAt, lastStepId?, sections }`; blank fields, blank repeat rows and empty checklist answers are omitted when saved.
- Writes are serialised with the Web Locks name `shelaw-dir-draft-write`, with a per-instance queue fallback when Web Locks is unavailable. Last write wins across tabs; there is no cross-tab merge. Connection loss/changes from another tab drop in-memory answers into a recoverable storage error instead of keeping stale plaintext on screen.
- Technical guardrails (not legal limits, and never presented as legal rules): 20,000 characters per text/textarea field, 25 entries per repeatable section, 2 MiB per serialized draft and 200 characters for the stored resume-step ID. These are generous input/draft-size guards only; canonical content does not mark any DIR field as required.
- An unreadable or incompatible saved draft is not opened. The screen explains the state and offers a confirmed **Clear draft** action, which removes the fixed record and starts a blank draft. Clearing removes the record from this browser's storage but does not guarantee secure physical erasure from the device or browser.
- No in-app undo, version history, backup or export exists for DIR drafts. Browser storage clearing or private browsing can erase the saved draft.
- The Hindi DIR interface strings in `dir/labels.ts` are new interface copy and need review by a Hindi speaker before release. Member 2's content notes also flag the scanned Form I wording for Gazette/lawyer review.

### What is not in Stage 3

- At the end of Stage 3, the timeline, police jurisdiction finder and PDF dossier were still deferred. The police finder is covered by Stage 4 and the PDF dossier by Stage 5; the timeline remains deferred.
- No navigation, service-worker shell entry, shared layout or Safety changes were included in Stage 3.
- Stage 3 did not add any PDF generation, printing, export, submission, upload or backend sync; Stage 5 adds only the separate client-side `/dossier` PDF generator.

## Evidence vault (Stage 2)

The vault is local-only by design:

- There is no backend upload, network request, analytics call or new dependency. The vault does not write to `localStorage` or `sessionStorage` and does not log evidence content or metadata to the console.
- IndexedDB database `shelaw-evidence`, object store `evidence`, holds records shaped as `{ id, format, metadata, content }`. The `id` is a random UUID; `metadata` and `content` are separate authenticated ciphertext envelopes using distinct contexts (`evidence:v1:<id>:metadata` and `evidence:v1:<id>:content`). The record's title, note, dates, filenames, MIME types and content bytes are not stored in plaintext.
- Listing decrypts metadata only for the unlocked screen; content decrypts only when the user explicitly opens an item.
- Supported evidence types: text notes, photos, documents and existing audio files. There is no in-app microphone recording yet.
- Photos are signature-checked JPEG, PNG, WebP or GIF; audio is signature-checked MP3, WAV, Ogg, FLAC, MP4/M4A, WebM or AAC. Browser MIME declarations and file extensions are not trusted. Documents are stored as opaque bytes with `application/octet-stream` regardless of the declared type.
- Only validated photos and audio get local Blob URL previews via allowlisted media elements. SVG, HTML and other active formats are never rendered inline. Documents are download-only and are never previewed in-app; the download button warns that a downloaded copy leaves the vault and is no longer protected. Photo/audio previews use `<img>`/`<audio>` rather than an image optimizer so decrypted Blob URLs never leave the page.
- Limits: 20 MiB per photo, document or audio file; 100 KiB per text note; 120-character title; 2,000-character optional note; 100 MiB total vault content budget. Writes are serialised with Web Locks where available and a per-vault queue otherwise; the total budget is checked inside that lock. In browsers without Web Locks, concurrent tabs cannot share the write lock, so two tabs writing at the same moment could race the total budget (storage quota errors are still handled).
- Browser quota and write failures are reported without clearing the user's drafts in the add form. Unreadable or corrupted records appear as unreadable items that can be deleted without breaking the rest of the list.
- Before the first save, the screen requires an acknowledgement covering: a forgotten passcode cannot be recovered, clearing browser data may erase the vault, and the vault is not a backup. The acknowledgement and drafts reset on lock.
- Deleting items removes them from the vault, but the UI and these docs do not claim secure physical erasure from the device or browser storage. Clearing browser data or using private browsing can also erase the vault. No backup or export feature exists yet.

### What is not in Stage 2

- DIR form, timeline, police jurisdiction finder and PDF dossier were deferred in Stage 2; DIR form preparation was added in Stage 3, the police finder in Stage 4 and the dossier PDF in Stage 5. Timeline remains deferred.
- Vault export/backup, in-app audio recording, in-app document previews and friendly names for `shelaw-evidence` in Safety's data controls are out of scope for this slice.
- The Hindi vault interface strings in `vault/labels.ts` are new translation copy and need review by a Hindi speaker before release.

## Content pipeline

The canonical content remains in `content/member3/`. Never edit canonical legal content from this slice.

Generated copies live in `content/generated/` so Next.js can import them reliably. After a canonical file changes, run from the repository root:

```sh
node web/src/features/action-guides/content/sync.mjs
```

Then run the tests. `content/content.test.ts` compares the generated copies with the canonical files using paths resolved from the test file, not the current working directory. It fails if they differ.

## Legal content and UI labels

- Canonical legal content and source metadata are rendered as supplied, including English-only source titles and notes.
- `shared/labels.ts` contains interface labels only. These are not legal content. Its Hindi strings are new interface copy and are marked for review by a Hindi speaker.
- `GUIDANCE` statements show the canonical title "Practical guidance, not law" and are never presented as legal citations or external links.
- The checklist screen accepts optional `activeTags` for future integration. With no tags it shows every group; if tags match nothing, it shows an empty state without hiding the note, packaging tips, or safety notes.

## Remaining deferred work

The timeline, navigation changes, service-worker offline caching and ESLint isolation changes remain intentionally deferred. Stage 4 does not add `/police` and Stage 5 does not add `/dossier` to navigation or the service-worker shell cache. Stage 5 changes no Safety, layout, CSP, storage-format or dependency files.
