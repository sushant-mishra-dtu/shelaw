"""Hybrid retrieval: BM25 always, Nemotron embeddings in Qdrant through LlamaIndex when a key is set."""

from __future__ import annotations

import hashlib
import logging
import re
import threading
import time
from typing import Any

from rank_bm25 import BM25Okapi

from .config import Settings
from .ingest import Chunk, Section, load_corpus, make_chunks
from .schemas import Tag

log = logging.getLogger("shelaw.rag")

QUERY_TIMEOUT_S = 3.0  # a person is waiting, and BM25 already has an answer
RETRY_AFTER_S = 300.0

STOP = set(
    "a an and any are as at be been being by can could did do does for from had has have he her hers him his how i if in into is it "
    "its me my no not of on or our shall she should so such that the their them then there these they this to under was we were what when "
    "where which who will with would you your about after against also am because but get give go just know like make may more much now "
    "only other please said say some take tell than very want".split()
)

# Everyday words mapped to the words the Acts use.
EXPAND: dict[str, str] = {
    "beat": "physical abuse violence cruelty",
    "beaten": "physical abuse violence cruelty",
    "beats": "physical abuse violence cruelty",
    "hit": "physical abuse violence cruelty",
    "hits": "physical abuse violence cruelty",
    "slap": "physical abuse violence",
    "slapped": "physical abuse violence",
    "insults": "verbal emotional abuse",
    "taunts": "verbal emotional abuse",
    "taunting": "verbal emotional abuse",
    "house": "shared household reside residence",
    "home": "shared household reside residence",
    "evict": "evicted excluded shared household",
    "thrown": "evicted excluded shared household",
    "threw": "evicted excluded shared household",
    "salary": "economic abuse earnings monetary",
    "money": "monetary economic valuable security",
    "boss": "employer workplace",
    "manager": "employer workplace",
    "office": "workplace",
    "colleague": "employee workplace",
    "coworker": "employee workplace",
    "icc": "internal committee",
    "ic": "internal committee",
    "hr": "employer",
    "transfer": "transfer leave pendency inquiry",
    "fired": "threat detrimental employment status",
    "retaliation": "threat detrimental treatment employment status",
    "deadline": "period time limit",
    "kids": "child children custody",
    "children": "child custody",
    "jewellery": "stridhan property valuable",
    "gold": "stridhan property valuable",
    "lawyer": "legal aid services",
    "police": "police officer cognizable",
    "stalker": "stalking follows contact",
    "follows": "stalking follows contact",
    "following": "stalking follows contact",
    "instagram": "electronic communication internet",
    "whatsapp": "electronic communication internet",
    "online": "electronic internet",
    "photo": "image capture",
    "photos": "image capture",
    "video": "image capture",
    "leaked": "publishes transmits disseminates",
    "shared": "publishes transmits disseminates",
    "camera": "voyeurism capture image",
    "car": "property valuable security dowry",
    "alone": "sole testimony",
    "bail": "bailable non-bailable",
    "jail": "imprisonment punished",
    "punishment": "punished imprisonment fine",
    "shelter": "shelter home",
    "hospital": "medical facility",
    "doctor": "medical facility",
    "private": "camera confidential published",
    "secret": "published communicated identity",
    "confidential": "published communicated identity",
    "appeal": "appeal days",
}

TAG_SECTIONS: dict[Tag, tuple[str, ...]] = {
    "domestic_violence": (
        "PWDVA-3",
        "PWDVA-18",
        "PWDVA-19",
        "PWDVA-17",
        "PWDVA-12",
        "PWDVA-9",
        "BNS-85",
        "BNS-86",
        "PWDVA-5",
    ),
    "POSH": ("POSH-9", "POSH-3", "POSH-12", "POSH-19", "POSH-2", "POSH-11", "POSH-16", "BNS-75"),
    "cyberstalking": ("BNS-78",),
    "dowry": ("DPA-4", "DPA-3", "BNS-86", "BNS-85", "DPA-8B", "DPA-7", "DPA-2"),
    "sexual_harassment": ("BNS-75", "BNS-74", "BNS-79"),
    "stalking": ("BNS-78",),
    "voyeurism": ("BNS-77", "ITA-66E"),
    "image_abuse": ("ITA-66E", "BNS-77", "ITA-67"),
}


# Statute mapping: what a question is after, and the sections that settle it. One line per practical topic in the
# Acts, so a clear question reaches its section even when it shares few words with the statute.
FACETS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (r"live-?in|not married|unmarried|girlfriend|who (?:is|does the act) (?:covered|protect)", ("PWDVA-2",)),
    (
        r"(?:neighbou?r|friend|someone else|relative)\b.*(?:report|inform|tell)|report (?:it )?for (?:her|someone)",
        ("PWDVA-4",),
    ),
    (r"shelter|safe place|nowhere to (?:go|stay)|place to stay", ("PWDVA-6",)),
    (r"medical|hospital|doctor|injur|treatment", ("PWDVA-7", "PWDVA-20")),
    (r"incident report|\bDIR\b|protection officer", ("PWDVA-9",)),
    (
        r"how (?:quick|soon|fast|long)\w*.*(?:magistrate|hear|court|case)|first hearing|apply to (?:the )?(?:court|magistrate)",
        ("PWDVA-12",),
    ),
    (
        r"evict|(?:throw|threw|thrown|kick|kicked|push|pushed|turn|turned)\b.{0,20}\bout\b|(?:only )?in (?:his|their) name|leave (?:the|my) (?:house|home)|stay in (?:the|my)",
        ("PWDVA-17", "PWDVA-19"),
    ),
    (r"stop him|keep him away|restrain|contact(?:ing)? me again|protection orders?", ("PWDVA-18",)),
    (r"salary|money|maintenance|expenses|earnings|financial", ("PWDVA-20",)),
    (r"custody|my (?:child|children|kids|son|daughter)", ("PWDVA-21",)),
    (r"compensation|damages|mental (?:torture|agony)", ("PWDVA-22", "POSH-15")),
    (r"urgent|immediate(?:ly)? order|interim|ex.?parte|without (?:telling|informing) him", ("PWDVA-23",)),
    (
        r"another (?:city|state|town|place)|moved|(?:which|what) court|where (?:can|do|should) I (?:file|apply)|jurisdiction|file (?:it |the case )?(?:from )?here",
        ("PWDVA-27",),
    ),
    (r"(?:br[oe]ak|broke|broken|breach|violat|ignor|disobey)\w*.{0,30}\border", ("PWDVA-31", "PWDVA-32")),
    (
        r"stridhan|jewell?er|my gold|get (?:it|them|my \w+) back|return (?:of )?(?:my|the)|kept (?:my|the)",
        ("DPA-6", "PWDVA-19"),
    ),
    (
        r"no (?:internal )?(?:committee|ICC)|(?:small|tiny) (?:office|company|shop)|(?:only|just|than|under) (?:\d|two|three|four|five|six|seven|eight|nine|ten)\b|(?:owner|employer|director) (?:himself|is the)|against (?:the|my) (?:employer|owner)|domestic worker|house ?help|maid",
        ("POSH-6",),
    ),
    (
        r"(?:how|where|when) (?:do|can|should|to) (?:I )?(?:complain|file|report)|time limit|deadline|too late|months ago|(?:if|when) I (?:complain|report)",
        ("POSH-9",),
    ),
    (
        r"\bfir(?:e|ed|ing)\b|terminat|demot|promotion|appraisal|retaliat|lose my job|threat\w*.{0,30}job|job.{0,30}threat|bad review",
        ("POSH-3", "POSH-12", "POSH-19"),
    ),
    (r"settle|conciliat|compromise|apolog", ("POSH-10",)),
    (
        r"how long.*(?:committee|inquiry|take)|(?:inquiry|investigation).*(?:days|finish|complete|time)",
        ("POSH-11",),
    ),
    (
        r"transfer|leave\b.*(?:inquiry|complaint)|(?:inquiry|complaint).*\bleave\b|sit (?:near|with) him|work with him",
        ("POSH-12",),
    ),
    (r"after the (?:inquiry|report)|proved|found guilty|action against him", ("POSH-13",)),
    (
        r"(?:cannot|can'?t|could not|couldn'?t|no|not) (?:able to )?(?:prove|proof|evidence|witness)|false (?:complaint|case)|action.*against me",
        ("POSH-14",),
    ),
    (
        r"confidential|secret|privacy|private|my name|identity|(?:people|everyone|colleagues) (?:will )?(?:know|find out)",
        ("POSH-16", "PWDVA-16"),
    ),
    (r"appeal|not satisfied|unhappy with the (?:decision|report)", ("POSH-18", "PWDVA-29")),
    (
        r"(?:must|should|duty|duties|duty of|obligat).*(?:employer|company)|(?:employer|company).*(?:must|should|duty|duties|do)\b",
        ("POSH-19", "POSH-4"),
    ),
    (
        r"did(?: not|n'?t) (?:set up|make|constitute|act)|refus\w* to (?:act|set up)|no action by (?:the )?(?:company|employer|HR)|ignored my complaint",
        ("POSH-26", "POSH-18"),
    ),
    (
        r"who can (?:complain|file|report)|(?:parents?|father|mother|brother|sister|NGO).{0,20}(?:complain|file)|on my behalf",
        ("DPA-7", "PWDVA-12", "POSH-9"),
    ),
    (r"what (?:is|counts as) dowry|is (?:this|it) dowry|gifts?\b", ("DPA-2", "DPA-3")),
    (r"bail|settle.*dowry", ("DPA-8",)),
    (r"burden|who has to prove|prove (?:the )?dowry", ("DPA-8A",)),
    (r"dowry (?:prohibition )?officer", ("DPA-8B",)),
    (r"grop|molest|grabb?|touch|push(?:ed)? against|tore my|force on me", ("BNS-74", "BNS-75")),
    (r"undress|strip|disrob|tore my clothes", ("BNS-76",)),
    (r"gesture|whistl|catcall|comment|remark|insult\w* my modesty|eve.?teas", ("BNS-79", "BNS-75")),
    (r"spyware|monitor|reading my|check(?:s|ing) my phone|track", ("BNS-78",)),
    (r"morph|deepfake|obscene|porn", ("ITA-67", "BNS-77")),
)


def facets(query: str) -> list[str]:
    return list(
        dict.fromkeys(sid for rx, ids in FACETS if re.search(rf"\b(?:{rx})", query, re.I) for sid in ids)
    )


# Always part of the answer for this tag, whatever else the question mentions.
PINNED: dict[Tag, tuple[str, ...]] = {
    "domestic_violence": ("PWDVA-3", "PWDVA-18", "PWDVA-12", "PWDVA-9"),
    "POSH": ("POSH-9", "POSH-3", "POSH-12"),
    "dowry": ("DPA-4",),
}


def stem(word: str) -> str:
    for suffix in ("ations", "ation", "ingly", "ings", "ing", "edly", "ies", "ed", "es", "s"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            return word[: -len(suffix)]
    return word


def tokenize(text: str, expand: bool = False) -> list[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    if expand:
        words += [w for word in list(words) for w in EXPAND.get(word, "").replace("-", " ").split()]
    return [stem(w) for w in words if w not in STOP]


class Dense:
    """Nemotron embeddings stored in a local Qdrant collection, queried through LlamaIndex."""

    def __init__(self, settings: Settings, chunks: list[Chunk]) -> None:
        from llama_index.core import StorageContext, VectorStoreIndex
        from llama_index.core.base.embeddings.base import BaseEmbedding
        from llama_index.core.schema import TextNode
        from llama_index.vector_stores.qdrant import QdrantVectorStore
        from openai import OpenAI
        from qdrant_client import QdrantClient

        client = OpenAI(
            api_key=settings.api_key, base_url=settings.base_url, timeout=settings.timeout_s, max_retries=0
        )

        def embed(texts: list[str], kind: str) -> list[list[float]]:
            res = client.embeddings.create(
                model=settings.embed_model,
                input=texts,
                encoding_format="float",
                extra_body={"input_type": kind, "truncate": "END"},
                timeout=QUERY_TIMEOUT_S if kind == "query" else settings.timeout_s,
            )
            return [d.embedding for d in sorted(res.data, key=lambda d: d.index)]

        class NemotronEmbedding(BaseEmbedding):
            def _get_query_embedding(self, query: str) -> list[float]:
                return embed([query], "query")[0]

            async def _aget_query_embedding(self, query: str) -> list[float]:
                return self._get_query_embedding(query)

            def _get_text_embedding(self, text: str) -> list[float]:
                return embed([text], "passage")[0]

            def _get_text_embeddings(self, texts: list[str]) -> list[list[float]]:
                return embed(texts, "passage")

        digest = hashlib.sha256(
            ("\n".join(c.id + c.text for c in chunks) + settings.embed_model).encode()
        ).hexdigest()[:12]
        name = f"shelaw_{digest}"
        qdrant = (
            QdrantClient(path=settings.qdrant_path)
            if settings.qdrant_path
            else QdrantClient(location=":memory:")
        )
        try:
            store = QdrantVectorStore(client=qdrant, collection_name=name)
            model = NemotronEmbedding(model_name=settings.embed_model, embed_batch_size=32)
            ready = qdrant.collection_exists(name) and qdrant.count(name).count == len(chunks)
            if ready:
                index = VectorStoreIndex.from_vector_store(store, embed_model=model)
            else:
                if qdrant.collection_exists(name):
                    qdrant.delete_collection(name)
                    store = QdrantVectorStore(client=qdrant, collection_name=name)
                nodes = [
                    TextNode(
                        text=c.text, metadata={"chunk_id": c.id}, excluded_embed_metadata_keys=["chunk_id"]
                    )
                    for c in chunks
                ]
                index = VectorStoreIndex(
                    nodes, storage_context=StorageContext.from_defaults(vector_store=store), embed_model=model
                )
        except Exception:
            qdrant.close()  # the folder can be open only once, so a later try needs it free
            raise
        self._retriever: Any = index.as_retriever(similarity_top_k=12)

    def search(self, query: str) -> list[tuple[str, float]]:
        return [(r.node.metadata["chunk_id"], float(r.score or 0.0)) for r in self._retriever.retrieve(query)]


class Retriever:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.corpus: dict[str, Section] = load_corpus()
        self.chunks = make_chunks(self.corpus)
        self._by_id = {c.id: c for c in self.chunks}
        self._bm25 = BM25Okapi([tokenize(c.text) for c in self.chunks])
        self._dense: Dense | None = None
        self._dense_failed = False
        self._retry_at = float("inf")
        self._building = False
        self._lock = threading.Lock()

    def ready_dense(self) -> Dense | None:
        """The index if it can be used now. It never makes a person wait: building goes on in the background."""
        if not self.settings.live:
            return None
        if self._dense_failed:
            if time.monotonic() < self._retry_at:
                return None
            self._dense_failed = False
        if self._dense is None and not self._building:
            self._building = True
            threading.Thread(target=self._build, daemon=True).start()
        return self._dense

    def _build(self) -> None:
        try:
            self.dense()
        finally:
            self._building = False

    def _pause_dense(self) -> None:
        self._retry_at = time.monotonic() + RETRY_AFTER_S
        self._dense_failed = True

    def dense(self) -> Dense | None:
        """The index, built first if needed. This can take as long as the provider does."""
        if not self.settings.live or self._dense_failed:
            return None
        with self._lock:
            if self._dense is None and not self._dense_failed:
                try:
                    self._dense = Dense(self.settings, self.chunks)
                except Exception as exc:  # any provider or index problem falls back to BM25
                    log.warning("dense index unavailable, using BM25 only (%s)", type(exc).__name__)
                    self._pause_dense()
        return self._dense

    def bm25(self, query: str, top: int = 12) -> list[tuple[str, float]]:
        scores = self._bm25.get_scores(tokenize(query, expand=True))
        ranked = sorted(zip(self.chunks, scores, strict=True), key=lambda p: -p[1])[:top]
        return [(c.id, float(s)) for c, s in ranked if s > 0]

    def search(
        self, query: str, tags: list[Tag], named: list[str], top: int = 8, noted: frozenset[str] = frozenset()
    ) -> list[Section]:
        """Reciprocal rank fusion of BM25, dense, the topic map and the tag's core sections. Named sections come first.

        `noted` are the sections with a plain-language note. A section without one (commencement, rule-making and so
        on) is kept only when it is the best match for the words of the question.
        """
        lexical = self.bm25(query)
        floor = lexical[0][1] * 0.45 if lexical else 0.0
        lists: list[tuple[float, list[str]]] = [(1.0, [cid for cid, s in lexical if s >= floor])]
        if dense := self.ready_dense():
            try:
                lists.append((1.0, [cid for cid, _ in dense.search(query)]))
            except Exception as exc:
                log.warning("dense search failed, using BM25 only (%s)", type(exc).__name__)
                self._pause_dense()
        fused: dict[str, float] = {}
        for weight, ids in lists:
            seen: set[str] = set()
            for cid in ids:
                sid = self._by_id[cid].section_id
                if sid not in seen:
                    seen.add(sid)
                    fused[sid] = fused.get(sid, 0.0) + weight / (20 + len(seen))
        for tag in tags:
            for rank, sid in enumerate(TAG_SECTIONS[tag], 1):
                fused[sid] = fused.get(sid, 0.0) + 1.0 / (20 + rank)
        for rank, sid in enumerate(facets(query), 1):
            fused[sid] = fused.get(sid, 0.0) + 2.0 / (20 + min(rank, 4))
        allowed = self._acts_for(tags, named)
        best = self._by_id[lexical[0][0]].section_id if lexical else ""
        ranked = [
            sid
            for sid in sorted(fused, key=lambda s: -fused[s])
            if (not allowed or sid.split("-")[0] in allowed) and (not noted or sid in noted or sid == best)
        ]
        pinned = [sid for tag in tags for sid in PINNED.get(tag, ())]
        ordered = list(dict.fromkeys([*named, *ranked[:3], *pinned, *ranked]))
        return [self.corpus[sid] for sid in ordered[:top]]

    @staticmethod
    def _acts_for(tags: list[Tag], named: list[str]) -> set[str]:
        """Keep a workplace question away from the domestic violence Act, and the other way round."""
        acts = {sid.split("-")[0] for tag in tags for sid in TAG_SECTIONS[tag]}
        return acts | {sid.split("-")[0] for sid in named}
