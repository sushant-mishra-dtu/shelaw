# Test runner for the Member 1, 2 and 5 slices. Member 6 can extend it. On Windows use run.py, which has the same targets.
VENV ?= .venv
PY := $(VENV)/bin/python

.PHONY: setup setup-live test test-py test-scenarios test-web e2e eval live-check dev-voice dev-rag dev-web web-build

setup: ## Python 3.11 virtualenv plus web packages (no model downloads)
	python3.11 -m venv $(VENV)
	$(PY) -m pip install -q -e "services/rag[dev]" -e "services/voice[dev]"
	cd web && npm ci

setup-live: ## Adds the heavy speech and translation models' libraries
	$(PY) -m pip install -q -e "services/voice[live]"

test: test-py test-scenarios test-web

test-py:
	cd services/rag && ../../$(PY) -m pytest -q
	cd services/voice && ../../$(PY) -m pytest -q

test-scenarios: ## The five demo scenarios, with a stand-in for /triage
	$(PY) -m pytest -q tests

test-web:
	cd web && npm run typecheck && npm run lint && npm test

e2e: ## Real browser. First time: cd web && npx playwright install chromium
	cd web && npm run e2e

eval: ## 20-question set. Uses the live model when NVIDIA_API_KEY is set in services/rag/.env
	cd services/rag && ../../$(PY) eval/run_eval.py

live-check: ## Runs every live provider that has a key and writes live-check-results.json
	$(PY) services/live_check.py

dev-voice:
	cd services/voice && ../../$(PY) -m shelaw_voice.dev

dev-rag:
	cd services/rag && ../../$(PY) -m shelaw_rag.dev

dev-web:
	cd web && npm run dev

web-build: ## Production web app, with offline support
	cd web && npm run build && npm start
