# SheLaw: Voice of Justice

A mobile-first, multilingual, voice-first legal rights PWA for women in India. Built for HackRush 2026.

> This is legal information, not legal advice. In danger, call **112** (emergency) or **181** (women helpline).

## Layout

| Path | Owner | What it is |
|---|---|---|
| `services/voice/` | Member 1 | Speech, translation, analysis and text-to-speech (`/asr`, `/translate`, `/analyze`, `/tts`) |
| `services/platform/` | Member 6 | The one server for the app: `/triage`, plus the voice and legal services |
| `services/lawyers/` | Member 4 | Lawyer matching, intake, booking and the partner dashboards, under `/lawyer-matching` |
| `services/rag/` | Member 2 | Verified legal corpus and cited rights plan (`/rag/query`) |
| `content/member3/` | Member 2 writes, Member 3 uses | Zero-FIR guide, DIR form content, evidence checklist |
| `web/src/features/voice/` | Member 1 | Recorder, language picker, on-device clean-up |
| `web/src/features/rights/` | Member 2 | Legal Rights Plan screen |
| `web/src/app/page.tsx`, `portal/`, `channels/` | Member 6 | Home page, partner portal and channels preview (both with made-up data) |
| `web/src/features/action-guides/`, `web/src/app/{zero-fir,dir,evidence,dossier,police}/` | Member 3 | Zero FIR guide, Domestic Incident Report, evidence checklist and vault, dossier PDF, police finder |
| `web/src/features/lawyers/`, `web/src/app/(lawyers)/` | Member 4 | Find a lawyer, booking, reviews, lawyer portal and NGO dashboard (all with made-up advocates) |
| `web/src/features/safety/`, `web/public/` | Member 5 | Emergency, stealth, lock, encryption, panic-clear, PWA |

Slices never import or call each other. Member 6's platform server is the only place that joins them. The exception is Member 5's lock and encryption helper, which Members 3 and 4 use.

## Data rules

Use made-up stories only during the hackathon. Never commit `.env` files, API keys, recordings or real case details.

## Run it

Needs Python 3.11, Node 20.9 or newer, and FFmpeg.

**Windows, in PowerShell**

```powershell
winget install Python.Python.3.11
winget install OpenJS.NodeJS.LTS
winget install Gyan.FFmpeg
# Close this window and open a new one, so the three are found. Then, in the shelaw folder:
py -3.11 run.py setup        # virtualenv and web packages, no model downloads
Copy-Item web\.env.example web\.env.local
py -3.11 run.py dev-platform # window 1, port 8000: /triage, voice, legal and lawyers
py -3.11 run.py dev-web      # window 2, port 3000
```

**macOS and Linux**

```bash
make setup
cp web/.env.example web/.env.local
make dev-platform # terminal 1, port 8000: /triage, voice, legal and lawyers
make dev-web      # terminal 2, port 3000
```

Then open http://localhost:3000. Already set up before 24 December? Run `setup` once more and copy `web/.env.example` again.

**Docker** can run the server instead: `docker compose up --build`. It holds no speech or translation models, so speech falls back to the browser. For a deployed web app, set `PLATFORM_CORS` to its address.

To work on one service alone, use `dev-voice` (port 8001) or `dev-rag` (port 8002), and leave out `web/.env.local`.

Every `make` target below has the same name in `run.py`, so `make test` is `py -3.11 run.py test` on Windows. `py -3.11 run.py --help` lists them.

| Page | What it shows |
|---|---|
| `/`, `/portal`, `/channels` | Member 6: home, partner portal and WhatsApp and phone previews |
| `/voice`, `/voice/test` | Member 1: speak or type, translation, analysis, read-aloud |
| `/rights`, `/rights/test` | Member 2: rights plan with citations, refusals |
| `/zero-fir`, `/dir`, `/evidence/checklist`, `/evidence/vault`, `/dossier`, `/police` | Member 3: step by step guides, an encrypted report draft and vault, a PDF made on the phone from them, official police finders |
| `/find-lawyer`, `/match`, `/lawyers`, `/booking`, `/ratings` | Member 4: top 3 matches with reasons, profiles, demo booking and reviews |
| `/portal/lawyer`, `/ngo`, `/lawyers/test` | Member 4: demo dashboards, and 15 checks against the running server |
| `/emergency`, `/safety`, `/offline`, `/safety/test` | Member 5: help, lock, disguise, wipe, offline |

Offline support is on only in the production build: `make web-build`. The microphone, service worker and install need HTTPS or `localhost`, so use an HTTPS deployment to try it on a phone.

## Test it

```bash
make test         # all service, scenario and screen tests, types and lint. No keys needed
make eval         # the 20-question legal set
make e2e          # real browser. First time with make: cd web && npx playwright install chromium
make live-check   # every live model that has a key, result in live-check-results.json
```

## Keys

All optional. Without them the app uses typed text, main-point translation and checked legal notes. Copy each example file and fill in your own copy, which git ignores.

```powershell
Copy-Item services\rag\.env.example services\rag\.env
Copy-Item services\voice\.env.example services\voice\.env
notepad services\rag\.env
notepad services\voice\.env
```

| Variable | File | Turns on |
|---|---|---|
| `NVIDIA_API_KEY` | `services/rag/.env` | Nemotron answers and meaning-based search |
| `HF_TOKEN` | `services/voice/.env` | IndicTrans2 translation. Run `make setup-live` and accept the model terms on Hugging Face first |
| `BHASHINI_INFERENCE_API_KEY`, `BHASHINI_SERVICE_IDS` | `services/voice/.env` | Bhashini speech, translation and voices |

Whisper needs `make setup-live` but no key.

**Live checks on Windows**

```powershell
py -3.11 run.py setup-live
py -3.11 run.py live-check
py -3.11 run.py live-check --audio C:\path\to\story.m4a --language hi    # Whisper on a made-up recording
```

The first run downloads the models. If Python stops with `OMP: Error #15`, set `$env:KMP_DUPLICATE_LIB_OK = "TRUE"` in that window and try again. It is a workaround for two libraries bringing the same math runtime.

## Contracts

- `/triage` (Member 6): [services/platform/CONTRACT.md](services/platform/CONTRACT.md). It joins [voice](services/voice/CONTRACT.md) and [legal](services/rag/CONTRACT.md)
- App shell (Member 6) and encryption helper (Member 3): [web/src/features/safety/CONTRACT.md](web/src/features/safety/CONTRACT.md)
- Lawyer matching, its endpoints and a demo script (Member 4): [docs/LAWYER_MATCHING.md](docs/LAWYER_MATCHING.md)
- Action guides, vault and dossier (Member 3): [web/src/features/action-guides/README.md](web/src/features/action-guides/README.md)
- Guides and form content (Member 3): [content/member3/README.md](content/member3/README.md)
- Privacy: [docs/ZERO_LOG_CHECKLIST.md](docs/ZERO_LOG_CHECKLIST.md)

## Before real use

A lawyer should read the plain-language legal text. Native speakers should read the Hindi, Marathi and Tamil. The Delhi One Stop Centre list is from 2022, so confirm each address. The 37 advocates are made up, and the lawyer portal and NGO dashboard have no sign-in, so real advocates need real checks and a real login first.
