from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import math
import re
from typing import Any, Literal

import httpx

from app.core.config import get_settings

EMBEDDING_DIM = 1024
EmbeddingEngine = Literal["bge-m3", "gemini", "local-hash"]

_WHITESPACE_RE = re.compile(r"\s+")
_TOKEN_RE = re.compile(r"[a-z0-9+#]+")

_STOP_WORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "can",
        "do",
        "does",
        "enter",
        "for",
        "from",
        "has",
        "have",
        "how",
        "i",
        "in",
        "is",
        "it",
        "many",
        "me",
        "my",
        "of",
        "on",
        "or",
        "please",
        "provide",
        "share",
        "specify",
        "tell",
        "that",
        "the",
        "this",
        "to",
        "us",
        "we",
        "what",
        "which",
        "with",
        "would",
        "you",
        "your",
    }
)

_SYNONYM_MAP: dict[str, str] = {
    "ctc": "compensation",
    "salary": "compensation",
    "pay": "compensation",
    "package": "compensation",
    "remuneration": "compensation",
    "lpa": "compensation",
    "notice": "noticeperiod",
    "joining": "noticeperiod",
    "availability": "noticeperiod",
    "visa": "sponsorship",
    "sponsor": "sponsorship",
    "authorization": "sponsorship",
    "experience": "experience",
    "exp": "experience",
    "yrs": "years",
    "year": "years",
    "relocate": "relocation",
    "relocating": "relocation",
    "python3": "python",
    "postgres": "postgresql",
}


def normalize_label(text: str) -> str:
    """Lowercase and collapse whitespace cleanly for deterministic hashing."""
    return _WHITESPACE_RE.sub(" ", text.strip().lower())


def normalize_label_loose(text: str) -> str:
    """Lowercase, strip punctuation/symbols, and collapse whitespace for fuzzy matching."""
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", (text or "").lower())
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


def compute_label_hash(text: str) -> str:
    """Return SHA-256 hex digest of the normalized label text."""
    return hashlib.sha256(normalize_label(text).encode("utf-8")).hexdigest()


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Pure-Python cosine similarity safe on zero or mismatched vectors."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0

    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for a, b in zip(vec_a, vec_b, strict=True):
        dot += a * b
        norm_a += a * a
        norm_b += b * b

    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0

    sim = dot / (math.sqrt(norm_a) * math.sqrt(norm_b))
    return max(-1.0, min(1.0, sim))


def _hash_feature(feature: str) -> tuple[int, float]:
    digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
    bucket = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
    sign = 1.0 if (digest[4] & 1) == 0 else -1.0
    return bucket, sign


def _local_hash_embed(text: str) -> list[float]:
    """Deterministic 1024-dim unit-normalized feature-hashing embedding."""
    raw_tokens = _TOKEN_RE.findall(text.lower())
    filtered = [tok for tok in raw_tokens if tok not in _STOP_WORDS]
    tokens = filtered if filtered else raw_tokens

    vec = [0.0] * EMBEDDING_DIM
    if not tokens:
        return vec

    canonical_tokens = [_SYNONYM_MAP.get(tok, tok) for tok in tokens]

    for raw_tok, canon_tok in zip(tokens, canonical_tokens, strict=True):
        # Canonical word token (primary semantic weight)
        bucket, sign = _hash_feature(f"w:{canon_tok}")
        vec[bucket] += sign * 2.5

        # Preserve original surface token lightly so distinct synonyms stay distinguishable
        if raw_tok != canon_tok:
            r_bucket, r_sign = _hash_feature(f"r:{raw_tok}")
            vec[r_bucket] += r_sign * 0.75

        # Character 3-grams over canonical token for morphological robustness
        padded = f"^{canon_tok}$"
        for idx in range(max(0, len(padded) - 2)):
            ngram = padded[idx : idx + 3]
            g_bucket, g_sign = _hash_feature(f"g:{ngram}")
            vec[g_bucket] += g_sign * 0.8

    # Word bigrams on canonical tokens
    for idx in range(len(canonical_tokens) - 1):
        bigram = f"b:{canonical_tokens[idx]}_{canonical_tokens[idx + 1]}"
        b_bucket, b_sign = _hash_feature(bigram)
        vec[b_bucket] += b_sign * 1.5

    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 0.0:
        return vec
    return [v / norm for v in vec]


class EmbeddingService:
    """Pluggable 1024-dim embedding provider (bge-m3 | gemini | local-hash)."""

    def __init__(self, provider: str | None = None) -> None:
        self._provider_override = provider
        self._bge_model: Any | None = None

    def _resolve_provider(self) -> EmbeddingEngine:
        settings = get_settings()
        requested = (self._provider_override or settings.embedding_provider).strip().lower()

        if requested == "bge-m3":
            if importlib.util.find_spec("sentence_transformers") is not None:
                return "bge-m3"
            return "local-hash"

        if requested == "gemini":
            key = settings.gemini_api_key.strip()
            if key and not key.lower().startswith("replace_with_"):
                return "gemini"
            return "local-hash"

        if requested == "local-hash":
            return "local-hash"

        # Auto selection: local bge-m3 -> Gemini REST -> local-hash fallback
        if importlib.util.find_spec("sentence_transformers") is not None:
            return "bge-m3"

        key = settings.gemini_api_key.strip()
        if key and not key.lower().startswith("replace_with_"):
            return "gemini"

        return "local-hash"

    def _encode_bge_sync(self, texts: list[str]) -> list[list[float]]:
        if self._bge_model is None:
            from sentence_transformers import SentenceTransformer  # type: ignore[import-not-found]

            self._bge_model = SentenceTransformer("BAAI/bge-m3")

        raw_vectors = self._bge_model.encode(texts, normalize_embeddings=True)
        return [[float(x) for x in row] for row in raw_vectors]

    async def _encode_gemini(self, texts: list[str]) -> list[list[float]]:
        settings = get_settings()
        model = settings.gemini_embedding_model.strip() or "gemini-embedding-001"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:embedContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": settings.gemini_api_key.strip(),
        }

        async def _embed_one(client: httpx.AsyncClient, text: str) -> list[float]:
            payload = {
                "model": f"models/{model}",
                "content": {"parts": [{"text": text}]},
                "outputDimensionality": EMBEDDING_DIM,
            }
            response = await client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            body = response.json()
            values = body["embedding"]["values"]
            if not isinstance(values, list) or len(values) != EMBEDDING_DIM:
                raise ValueError("Unexpected Gemini embedding dimension")
            return [float(v) for v in values]

        async def _run_all() -> list[list[float]]:
            async with httpx.AsyncClient(timeout=4.0) as client:
                return list(
                    await asyncio.gather(*(_embed_one(client, text) for text in texts))
                )

        return await asyncio.wait_for(_run_all(), timeout=4.5)

    async def embed_texts(
        self,
        texts: list[str],
    ) -> tuple[list[list[float]], EmbeddingEngine]:
        if not texts:
            return [], self._resolve_provider()

        engine = self._resolve_provider()

        if engine == "bge-m3":
            try:
                vectors = await asyncio.to_thread(self._encode_bge_sync, texts)
                return vectors, "bge-m3"
            except (ImportError, RuntimeError, OSError, ValueError):
                pass

        if engine == "gemini":
            try:
                vectors = await self._encode_gemini(texts)
                return vectors, "gemini"
            except (httpx.HTTPError, KeyError, TypeError, ValueError, TimeoutError, asyncio.TimeoutError):
                pass

        return [_local_hash_embed(text) for text in texts], "local-hash"


_default_embedding_service: EmbeddingService | None = None


def get_embedding_service() -> EmbeddingService:
    global _default_embedding_service
    if _default_embedding_service is None:
        _default_embedding_service = EmbeddingService()
    return _default_embedding_service
