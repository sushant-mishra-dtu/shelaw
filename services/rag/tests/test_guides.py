"""The offline guides shipped with the web app must match the checked answers."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from make_guides import OUT, build


def test_guides_are_up_to_date() -> None:
    for name, text in build().items():
        assert (OUT / name).read_text(encoding="utf-8") == text, f"run make_guides.py ({name})"
