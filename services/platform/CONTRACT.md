# Platform contract (Member 6)

One FastAPI server on port 8000. It holds `/triage`, `/health`, every endpoint of the voice and legal services, and lawyer matching under `/lawyer-matching`, so the web app needs one address.

## `POST /triage`

```json
{ "text": "मेरे पति मुझे मारते हैं", "language": "hi" }
```

`text` is up to 4,000 characters, in any of the supported languages. `language` may be left out, and is then detected.

It translates, analyzes, then asks the legal service. The reply is the legal service's reply (see `services/rag/CONTRACT.md`) with these on top:

| Field | Use |
|---|---|
| `urgency` | `none`, `elevated` or `emergency`: the higher of the voice and legal checks. On `emergency`, show `helplines` before anything else |
| `helplines` | 112 and 181. Always there, even when a step failed |
| `language` | The language she used |
| `analysis` | What `/analyze` found: kind of problem, people, dates and the words behind the urgency. `null` if that step failed |
| `translation_degraded` | `true` when only the main points were understood. Tell her so |

`status` is `no_verified_information` when the question is outside the five Acts. Show `message` as it is.

If the legal service fails, a checked saved answer is used, but only when it fits her kind of problem. If the danger check fails, `urgency` is at least `elevated`.

## Privacy

- Errors are `{ "error": { "code", "message" } }` and never repeat the text. Logs hold error types only, and there is no access log.
- Only the addresses in `PLATFORM_CORS` may read replies from a browser. The default is `http://localhost:3000`.
- Mask names and numbers on the phone first, as `<VoiceCapture>` does.
