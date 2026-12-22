"""run.py is the Windows way in, so it must cover the Makefile and stop on the first error."""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO))
import run  # noqa: E402


def test_it_has_every_makefile_target() -> None:
    phony = re.search(r"^\.PHONY: (.+)$", (REPO / "Makefile").read_text(encoding="utf-8"), re.M)
    assert phony and set(phony[1].split()) == set(run.TARGETS)


def test_windows_paths() -> None:
    assert run.venv_python(windows=True).parts[-2:] == ("Scripts", "python.exe")


def test_it_stops_at_the_first_failure(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    ran = tmp_path / "ran"
    monkeypatch.setattr(run, "venv_python", lambda: Path(sys.executable))
    monkeypatch.setattr(run, "need_ffmpeg", lambda: run.python("-c", "raise SystemExit(3)"))
    monkeypatch.setattr(run, "npm", lambda *_: ran.touch())
    with pytest.raises(SystemExit, match="code 3"):
        run.main(["test"])
    assert not ran.exists()


def test_steps_print_indian_scripts(
    monkeypatch: pytest.MonkeyPatch, capfd: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("PYTHONIOENCODING", "")
    monkeypatch.setenv("LC_ALL", "C")
    run.step(sys.executable, "-c", "print('\\u092e\\u0926\\u0926 \\u0b89\\u0ba4\\u0bb5\\u0bbf')")
    assert "मदद உதவி" in capfd.readouterr().out


def test_a_missing_tool_is_named(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(run.shutil, "which", lambda _: None)
    monkeypatch.setattr(run, "WINDOWS", True)
    with pytest.raises(SystemExit, match=r"winget install Gyan\.FFmpeg"):
        run.need_ffmpeg()
