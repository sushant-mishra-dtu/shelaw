import json
from pathlib import Path

import pytest

from shelaw_rag.config import CORPUS_DIR
from shelaw_rag.guard import IPC, claim_problem
from shelaw_rag.ingest import EXPECTED, load_corpus, make_chunks, parse_raw, raw_files, to_json
from shelaw_rag.plan import load_notes
from shelaw_rag.retrieve import FACETS, PINNED, TAG_SECTIONS

REPO = Path(__file__).resolve().parents[3]


def test_every_listed_section_is_present_and_nothing_else() -> None:
    corpus = load_corpus()
    assert set(corpus) == {f"{act}-{n}" for act, nums in EXPECTED.items() for n in nums}
    assert len(corpus) == 90


@pytest.mark.parametrize("path", raw_files(), ids=lambda p: p.stem)
def test_json_matches_the_copied_text(path: Path) -> None:
    assert (CORPUS_DIR / f"{path.stem}.json").read_text(encoding="utf-8") == to_json(parse_raw(path))


def test_sections_have_text_source_and_date() -> None:
    for s in load_corpus().values():
        assert len(s.text) > 40 and s.heading
        assert s.source_url.startswith("https://indiacode.gov.in/act/")
        assert s.as_on >= "2025-01-01"


def test_chunks_cover_all_text() -> None:
    corpus = load_corpus()
    chunks = make_chunks(corpus)
    for s in corpus.values():
        joined = "\n".join(c.text.split("\n", 1)[1] for c in chunks if c.section_id == s.id)
        assert joined == s.text


def test_notes_rest_on_exact_quotes() -> None:
    corpus = load_corpus()
    for n in load_notes():
        assert claim_problem(n["text"], n["quote"], corpus.get(n["id"])) is None, n


def test_statute_maps_only_name_real_sections() -> None:
    corpus = load_corpus()
    ids = {i for m in (TAG_SECTIONS, PINNED) for v in m.values() for i in v} | {
        i for _, v in FACETS for i in v
    }
    assert ids <= set(corpus)


def test_ipc_mentions_in_the_acts_carry_a_bns_note() -> None:
    corpus = load_corpus()
    assert "BNS sections 85 and 86" in (corpus["PWDVA-5"].note or "")
    assert "BNS section 79" in (corpus["POSH-11"].note or "")
    assert corpus["PWDVA-17"].note is None


def test_member3_content_cites_only_named_sources() -> None:
    allowed_extra = {"BNSS-173", "PWDVR-5", "PWDVR-17", "PWDVR-FORM-I", "GUIDANCE"}
    corpus = load_corpus()
    files = sorted((REPO / "content" / "member3").glob("*.json"))
    assert {f.stem for f in files} == {"zero_fir_guide", "dir_form", "evidence_checklist"}
    for f in files:
        doc = json.loads(f.read_text(encoding="utf-8"))
        declared = set(doc["sources"])
        assert declared <= set(corpus) | allowed_extra

        def walk(node: object, declared: set[str] = declared) -> None:
            if isinstance(node, dict):
                if "source" in node:
                    assert node["source"] in declared, node
                for key, value in node.items():
                    if key in {"en", "hi"} and isinstance(value, str):
                        assert value.strip() and not IPC.search(value)
                    walk(value)
            elif isinstance(node, list):
                for v in node:
                    walk(v)

        walk(doc)
