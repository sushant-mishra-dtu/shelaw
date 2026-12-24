"""The Makefile's targets for any system, with nothing to install first. On Windows, in PowerShell:

    py -3.11 run.py setup

Add --help for the list. It stops at the first step that fails.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

REPO = Path(__file__).resolve().parent
WINDOWS = os.name == "nt"
RAG, VOICE, WEB = REPO / "services" / "rag", REPO / "services" / "voice", REPO / "web"
LAWYERS, PLATFORM = REPO / "services" / "lawyers", REPO / "services" / "platform"


def venv_python(windows: bool = WINDOWS) -> Path:
    return REPO / ".venv" / ("Scripts/python.exe" if windows else "bin/python")


def step(*command: str | Path, cwd: Path = REPO) -> None:
    line = [str(c) for c in command]
    print(f"\n> {' '.join([Path(line[0]).name, *line[1:]])}", flush=True)
    # UTF-8 everywhere: a Windows console otherwise uses an older code page that has no Hindi, Marathi or Tamil.
    code = subprocess.run(line, cwd=cwd, env={**os.environ, "PYTHONUTF8": "1"}, check=False).returncode
    if code:
        sys.exit(f"\nStopped: that step failed with code {code}.")


def python(*args: str | Path, cwd: Path = REPO) -> None:
    if not venv_python().exists():
        sys.exit("Run the setup target first.")
    step(venv_python(), *args, cwd=cwd)


def tool(name: str, windows_id: str) -> str:
    """The full path matters on Windows, where npm is npm.cmd."""
    found = shutil.which(name)
    if not found:
        how = f"winget install {windows_id}, then open a new terminal" if WINDOWS else f"install {name}"
        sys.exit(f"{name} was not found. To fix it: {how}.")
    return found


def npm(*args: str) -> None:
    step(tool("npm", "OpenJS.NodeJS.LTS"), *args, cwd=WEB)


def need_ffmpeg() -> None:
    tool("ffmpeg", "Gyan.FFmpeg")


def setup() -> None:
    """Python packages and web packages, no model downloads"""
    if sys.version_info[:2] != (3, 11):
        sys.exit("Please use Python 3.11: py -3.11 run.py setup" if WINDOWS else "Please use python3.11")
    if not venv_python().exists():
        step(sys.executable, "-m", "venv", REPO / ".venv")
    packages = [arg for p in (RAG, VOICE, LAWYERS, PLATFORM) for arg in ("-e", f"{p}[dev]")]
    python("-m", "pip", "install", "-q", *packages)
    npm("ci")


def setup_live() -> None:
    """Adds Whisper and the translation libraries"""
    python("-m", "pip", "install", "-q", "-e", f"{VOICE}[speech]")
    python("-m", "pip", "install", "-q", "-e", f"{VOICE}[translate]")


def test_py() -> None:
    """Service tests"""
    need_ffmpeg()
    python("-m", "pytest", "-q", cwd=RAG)
    python("-m", "pytest", "-q", cwd=VOICE)
    python("-m", "pytest", "-q", cwd=LAWYERS)
    python("-m", "pytest", "-q", cwd=PLATFORM)


def test_scenarios() -> None:
    """The five demo scenarios, through /triage"""
    python("-m", "pytest", "-q", "tests")


def test_web() -> None:
    """Types, lint and screen tests"""
    npm("run", "typecheck")
    npm("run", "lint")
    npm("test")


def test() -> None:
    """All tests. No keys needed"""
    test_py()
    test_scenarios()
    test_web()


def e2e() -> None:
    """Real browser tests. Downloads Chromium the first time"""
    step(tool("npx", "OpenJS.NodeJS.LTS"), "playwright", "install", "chromium", cwd=WEB)
    npm("run", "e2e")


def evaluate(*args: str) -> None:
    """The 20 legal questions, or another set with --set"""
    python("eval/run_eval.py", *args, cwd=RAG)


def live_check(*args: str) -> None:
    """Every live model that has a key. Add --audio FILE --language hi for a recording"""
    need_ffmpeg()
    python(REPO / "services" / "live_check.py", *args, cwd=Path.cwd())


def dev_platform() -> None:
    """The whole API on port 8000: /triage, voice, legal and lawyers"""
    need_ffmpeg()
    python("-m", "shelaw_platform.main", cwd=PLATFORM)


def dev_voice() -> None:
    """Voice service alone on port 8001"""
    need_ffmpeg()
    python("-m", "shelaw_voice.dev", cwd=VOICE)


def dev_rag() -> None:
    """Legal service alone on port 8002"""
    python("-m", "shelaw_rag.dev", cwd=RAG)


def dev_web() -> None:
    """Web app on port 3000"""
    npm("run", "dev")


def web_build() -> None:
    """Production web app on port 3000, with offline support"""
    npm("run", "build")
    npm("start")


TARGETS: dict[str, Callable[..., None]] = {
    "setup": setup,
    "setup-live": setup_live,
    "test": test,
    "test-py": test_py,
    "test-scenarios": test_scenarios,
    "test-web": test_web,
    "e2e": e2e,
    "eval": evaluate,
    "live-check": live_check,
    "dev-platform": dev_platform,
    "dev-voice": dev_voice,
    "dev-rag": dev_rag,
    "dev-web": dev_web,
    "web-build": web_build,
}
TAKES_ARGUMENTS = {"eval", "live-check"}


def main(argv: list[str]) -> None:
    name, rest = (argv[0], argv[1:]) if argv else ("--help", [])
    if name not in TARGETS or (rest and name not in TAKES_ARGUMENTS):
        for target, work in TARGETS.items():
            print(f"  {target:16}{work.__doc__}")
        sys.exit(0 if name in ("--help", "-h") else 2)
    try:
        TARGETS[name](*rest)
    except KeyboardInterrupt:  # Ctrl+C is how the dev servers are meant to stop
        sys.exit(130)


if __name__ == "__main__":
    main(sys.argv[1:])
