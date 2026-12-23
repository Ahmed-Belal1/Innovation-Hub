"""Loopback Nomic inference and a restartable, single-worker SQLite index."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import hashlib
import http.client
import json
import logging
import math
import os
from pathlib import Path
import re
import sqlite3
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from .config import database_path
from .db import connect, initialize
from .ideas import now

DIMENSIONS = 768
RECIPE = "nomic-doc-v1"
REVISION = "0a109f422b47e3a30ba2b10eca18548e944e8a23073ee3f3e947efcf3c45e59f"
FIELDS = ("title", "problem", "solution", "benefits")


class Unavailable(Exception):
    """Only fixed, non-sensitive codes cross the provider boundary."""


def document(row) -> str:
    parts = [f"{key.title()}: {' '.join(row[key].split())}" for key in FIELDS if row[key].strip()]
    return "search_document: " + "\n".join(parts)


def query(text: str) -> str:
    return "search_query: " + " ".join(text.split())


def unit(values, *, stored=False) -> list[float]:
    try:
        if (not isinstance(values, list) or len(values) != DIMENSIONS
                or any(type(v) not in (float, int) or not math.isfinite(v) for v in values)):
            raise Unavailable("invalid_vector")
        norm = math.hypot(*values)
        if not math.isfinite(norm) or not norm or (stored and not math.isclose(norm, 1, abs_tol=1e-6)):
            raise Unavailable("invalid_vector")
        return values if stored else [v / norm for v in values]
    except OverflowError:
        raise Unavailable("invalid_vector") from None


class Ollama:
    def __init__(self):
        self.url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
        self.model = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")
        if ":" not in self.model:
            self.model += ":latest"
        self.digest = os.getenv("OLLAMA_EMBED_DIGEST", REVISION)

    def _request(self, path, deadline, payload=None):
        try:
            addr = urlsplit(self.url)
            if (addr.scheme != "http" or addr.hostname not in {"127.0.0.1", "localhost", "::1"}
                    or addr.username is not None or addr.path.strip("/") or addr.query or addr.fragment
                    or not re.fullmatch(r"nomic-embed-text:[a-zA-Z0-9_.-]+", self.model)
                    or not re.fullmatch("[0-9a-f]{64}", self.digest)):
                raise Unavailable("configuration")
            remaining = deadline - monotonic()
            if remaining <= 0:
                raise Unavailable("timeout")
            with closing(http.client.HTTPConnection(addr.hostname, addr.port or 11434, timeout=remaining)) as conn:
                conn.request("POST" if payload else "GET", path, json.dumps(payload) if payload else None,
                             {"Content-Type": "application/json"})
                with conn.getresponse() as response:
                    if response.status != 200:
                        raise Unavailable("provider_error")
                    data = json.loads(response.read(2_000_000))
                    if not isinstance(data, dict):
                        raise Unavailable("bad_response")
                    return data
        except (OSError, ValueError, http.client.HTTPException, RecursionError):
            raise Unavailable("offline") from None

    def _check_revision(self, deadline):
        tags = self._request("/api/tags", deadline).get("models")
        if not isinstance(tags, list) or not any(
            isinstance(item, dict) and item.get("name") == self.model and item.get("digest") == self.digest
            for item in tags
        ):
            raise Unavailable("model_revision")

    def encode(self, texts: list[str]) -> list[list[float]]:
        deadline = monotonic() + 100
        self._check_revision(deadline)
        out = self._request("/api/embed", deadline, {
            "model": self.model, "input": texts, "truncate": False, "keep_alive": "30m",
        })
        vectors = out.get("embeddings")
        if out.get("model") != self.model or not isinstance(vectors, list) or len(vectors) != len(texts):
            raise Unavailable("bad_response")
        self._check_revision(deadline)
        return [unit(v) for v in vectors]


SOURCE = """SELECT i.id,i.title,i.problem,i.solution,i.benefits,e.*
            FROM ideas i LEFT JOIN idea_embeddings e ON e.idea_id=i.id"""


class Index:
    interactive_timeout = 4

    def __init__(self, path: Path, client: Ollama):
        self.path = path
        self.client = client
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="local-index")
        self._lock = Lock()
        self._backfill = None

    def schedule(self, idea_id=None):
        with self._lock:
            if idea_id is None and self._backfill and not self._backfill.done():
                return
            job = self.pool.submit(self._run, idea_id)
            if idea_id is None:
                self._backfill = job

    def interactive(self, text):
        # Closing a cold /embed request can cancel model loading. Let it finish
        # locally, but never make the user wait for the full cold-start budget.
        job = self.pool.submit(self.client.encode, [text])
        try:
            return job.result(timeout=self.interactive_timeout)[0]
        except TimeoutError:
            job.cancel()  # Removes queued work only. Running requests finish.
            raise Unavailable("timeout") from None

    def _run(self, idea_id):
        try:
            self.refresh(idea_id)
        except sqlite3.Error:
            logging.warning("Index deferred. Run the catch-up command when SQLite is available.")

    def fingerprint(self, row):
        text = "\0".join((self.client.model, self.client.digest, RECIPE, document(row)))
        return hashlib.sha256(text.encode()).hexdigest()

    def vector(self, row):
        if (row["state"] != "ready" or row["model"] != self.client.model
                or row["model_digest"] != self.client.digest or row["recipe_version"] != RECIPE
                or row["dimensions"] != DIMENSIONS or row["content_hash"] != self.fingerprint(row)):
            return None
        try:
            return unit(json.loads(row["vector_json"]), stored=True)
        except (Unavailable, ValueError, TypeError, RecursionError):
            return None

    def _save(self, rows, vectors=None, error=None):
        # No provider calls while a connection or write lock is held.
        with closing(connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            for n, row in enumerate(rows):
                current = db.execute(SOURCE + " WHERE i.id=?", (row["id"],)).fetchone()
                if not current or self.fingerprint(current) != self.fingerprint(row) or self.vector(current):
                    continue
                state = "failed" if error else "ready" if vectors else "pending"
                db.execute("""
                    INSERT INTO idea_embeddings
                        (idea_id,model,model_digest,recipe_version,content_hash,dimensions,vector_json,
                         state,indexed_at,error_code) VALUES (?,?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(idea_id) DO UPDATE SET
                        model=excluded.model,model_digest=excluded.model_digest,recipe_version=excluded.recipe_version,
                        content_hash=excluded.content_hash,dimensions=excluded.dimensions,vector_json=excluded.vector_json,
                        state=excluded.state,indexed_at=excluded.indexed_at,error_code=excluded.error_code""",
                    (row["id"], self.client.model, self.client.digest, RECIPE, self.fingerprint(row), DIMENSIONS,
                     json.dumps(vectors[n]) if vectors else None, state, now() if vectors else None, error))

    def refresh(self, idea_id=None):
        with closing(connect(self.path, readonly=True)) as db:
            rows = db.execute(SOURCE + " WHERE ? IS NULL OR i.id=? ORDER BY i.id", (idea_id, idea_id)).fetchall()
        missing = [r for r in rows if self.vector(r) is None]
        if missing:
            self._save(missing)
        generated = 0
        error = None
        for start in range(0, len(missing), 4):
            batch = missing[start:start + 4]
            try:
                vectors = self.client.encode([document(row) for row in batch])
            except Unavailable as exc:
                error = str(exc)
                self._save(missing[start:], error=error)
                break
            self._save(batch, vectors)
            generated += len(batch)
        return {"existing": len(rows) - len(missing), "generated": generated,
                "deferred": len(missing) - generated, "error": error}


if __name__ == "__main__":
    path = database_path()
    initialize(path)
    start = monotonic()
    result = Index(path, Ollama()).refresh()
    print(result, f"{monotonic() - start:.2f}s")
    raise SystemExit(int(bool(result["deferred"])))
