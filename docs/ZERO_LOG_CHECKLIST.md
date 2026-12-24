# Zero-log checklist

Every line has a test that fails when it stops being true, or a named owner. "Zero-log" covers our own app and servers. It does not cover outside providers, which are listed at the end.

## On the phone

| | Rule | Proof |
|---|---|---|
| ✅ | Sound files lose their metadata before they are sent, and get a random name | `voice.test.tsx`: "clean sound files" |
| ✅ | Names, phone numbers, emails and ID numbers are hidden before text is sent, and she sees the text first | `voice.test.tsx`: "hiding details in text", "requests" |
| ✅ | A recording waiting for a connection is encrypted, expires after a day and is deleted once sent | `voice.test.tsx`: "recordings waiting for a connection" |
| ✅ | Stories, transcripts and answers are never written to storage | `safety.test.tsx`: "nothing is logged" |
| ✅ | No analytics, no console output | `safety.test.tsx`: "nothing is logged" |
| ✅ | API replies and personal pages are never cached | `sw.test.ts` |
| ✅ | One button erases settings, databases, caches and the service worker | `safety.test.tsx`: "erase everything" |
| ✅ | Location is compared on the phone and never sent to us | `safety.test.tsx`: "uses her location only on the phone" |
| ✅ | The evidence vault and the report draft store only encrypted data and close in `onPanic` | `vault.test.ts`, `EvidenceVaultScreen.test.tsx`, `draft.test.ts`, `DirDraftScreen.test.tsx` |
| ✅ | The dossier PDF is made on the phone from what she ticks, with no network calls. The page warns that the downloaded file is not protected | `DossierScreen.test.tsx`, `generate.test.ts` |
| ✅ | The lawyer pages keep her story in the tab's memory only, and the wipe clears it | `lawyers.test.tsx` |
| ✅ | No made-up advocate has a link that could carry her story to a real person | `lawyers.test.tsx`, `services/lawyers/tests` |

## On our servers

| | Rule | Proof |
|---|---|---|
| ✅ | Voice and legal services save nothing and send `Cache-Control: no-store` | `services/voice/tests`, `services/rag/tests` |
| ✅ | Error replies and logs never repeat what she said | `services/voice/tests`, `services/rag/tests` |
| ✅ | Lawyer matching keeps what she agrees to share in memory only, until the server stops. Its errors and logs never repeat it | `services/lawyers/tests/test_privacy.py` |
| ⬜ | The lawyer portal and NGO dashboard need a sign-in before real use. Until then anyone who can reach the server can read shared intakes | Owner: Member 4 |
| ✅ | Uploads sit in a private temporary folder, in memory on Linux, and are removed at once | `services/voice/shelaw_voice/audio.py` |
| ✅ | The combined server logs no bodies, query strings or IP addresses, and its errors never repeat what she said | `services/platform/tests` |
| ⬜ | Any proxy in front of it logs none of these either | Owner: Member 6 |
| ⬜ | Hosting is set to keep no request logs, and crash reports are off | Owner: Member 6 |

## Outside providers

Each one runs only if its key is set. What they keep is up to their terms, so do not promise zero-log for them.

| Provider | Gets | When |
|---|---|---|
| NVIDIA hosted models | The English text after hiding details, and law sections | `NVIDIA_API_KEY` is set |
| Bhashini | The cleaned recording or the text after hiding details | `BHASHINI_INFERENCE_API_KEY` is set |
| Hugging Face | Nothing she says. Models are downloaded and run on our machine | First start of the live setup |
| The browser's speech service | Her voice, directly from the browser | Only after she agrees on screen, or on-device where the browser supports it |

## What nobody can promise

- "Erase everything" clears her phone. An intake she already shared with an advocate is on the server until it stops.
- Browser history, screenshots, downloads, the call list and an installed icon stay until she removes them. The safety page says this.
- Hiding names is not perfect. That is why she checks the text before it is sent.
- A voice can identify a person. The recording screen says this and offers typing.
- Quick exit hides the page. It does not hide that the site was visited.
