# SheLaw: Voice of Justice

A mobile-first, multilingual, voice-first legal rights PWA for women in India. Built for HackRush 2026.

> This is legal information, not legal advice. In danger, call **112** (emergency) or **181** (women helpline).

## Layout

| Path | Owner | What it is |
|---|---|---|
| `services/voice/` | Member 1 | Speech, translation, analysis and text-to-speech (`/asr`, `/translate`, `/analyze`, `/tts`) |
| `services/rag/` | Member 2 | Verified legal corpus and cited rights plan (`/rag/query`) |
| `content/member3/` | Member 2 writes, Member 3 uses | Zero-FIR guide, DIR form content, evidence checklist |
| `web/src/features/voice/` | Member 1 | Recorder, language picker, on-device clean-up |
| `web/src/features/rights/` | Member 2 | Legal Rights Plan screen |
| `web/src/features/safety/` | Member 5 | Emergency, stealth, lock, encryption, panic-clear, PWA |

Slices never import or call each other. Member 6's `/triage` is the only place that joins them.

## Data rules

Use made-up stories only during the hackathon. Never commit `.env` files, API keys, recordings or real case details.
