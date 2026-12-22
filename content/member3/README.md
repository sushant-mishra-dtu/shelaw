# Content for Member 3

Content only. The Zero-FIR, DIR and evidence screens, the vault and the PDF are Member 3's.

| File | Feature | What it holds |
|---|---|---|
| `zero_fir_guide.json` | 14 | Steps, rights, what to do if refused, what to bring |
| `dir_form.json` | 15 | Every part of Form I as fields: `id`, `type`, `label`, `options` |
| `evidence_checklist.json` | 18 | Checklist grouped by tag, tamper-evident packaging tips, safety notes |

**Shape.** Every piece of text is `{ "en": "...", "hi": "..." }`. Every statement has a `source` that is a key of the file's own `sources`. `GUIDANCE` means a practical tip and not law, so please show it that way.

**Form fields.** `type` is `text`, `textarea`, `number`, `tel` or `checklist`. A section with `"repeat": true` can have several rows. `"personal": true` marks a field that identifies someone: encrypt it at rest and never send it to a model.

**Evidence groups.** `tags` match the tags from `POST /rag/query`, so you can show only the groups that fit.

**Before real use.** A lawyer should read all three files. The Form I wording comes from a scanned official copy, so compare it with the Gazette before printing an official form. A native speaker should read the Hindi.

Tests in `services/rag/tests/test_corpus.py` fail if a statement cites a source that is not declared.
