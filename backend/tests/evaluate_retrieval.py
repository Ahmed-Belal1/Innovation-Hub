"""Opt-in real Ollama evaluation. Only ever writes to a temporary database."""
from contextlib import closing
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter

from backend.app import retrieval
from backend.app.contracts import Filters
from backend.app.db import connect, initialize, verify
from backend.app.embeddings import Index, Ollama, Unavailable, document
from backend.tests.retrieval_cases import CONTROLS, INTERVIEW, PARAPHRASES


class Measured(Ollama):
    def __init__(self):
        super().__init__()
        self.requests = 0
        self.times = []
        self.last = None

    def _request(self, *args):
        self.requests += 1
        return super()._request(*args)

    def encode(self, texts, **kwargs):
        start = perf_counter()
        result = super().encode(texts, **kwargs)
        self.times.append(round(1000 * (perf_counter() - start), 1))
        self.last = result[0]
        return result


def run(path):
    initialize(path)
    provider = Measured()
    index = Index(path, provider)
    start = perf_counter()
    first = index.refresh()
    print("Backfill", first, round(1000 * (perf_counter() - start), 1), "ms", provider.times)
    assert first["generated"] == 24
    initialize(path)
    client = Measured()
    restarted = Index(path, client)
    print("Restart", restarted.refresh(), "requests", client.requests)
    assert client.requests == 0
    with closing(connect(path, readonly=True)) as db:
        assert verify(db)["idea_embeddings"] == 24
        pool = retrieval.candidates(db, restarted, 1, Filters())
        neighbors = retrieval.candidates(db, restarted, 1)
        assert len(pool.rows) == 24 and len(neighbors.rows) == 22

    hits = controls = timeouts = 0
    for text, target in PARAPHRASES + [(q, None) for q in CONTROLS]:
        for attempt in range(2):
            try:
                result = retrieval.semantic(restarted, pool, Filters(mode="semantic", q=text))
                break
            except Unavailable as exc:
                if attempt:
                    raise
                print("Retry", str(exc))
                timeouts += 1
        ids = [c.id for c in result.items[:3]]
        print(text, "=>", ids, "best", round(pool.rank(client.last)[0][0], 4), client.times[-1], "ms")
        if target is None:
            controls += not ids
        else:
            hits += target in ids
            if target == 9:
                assert target in ids

    encoded = restarted.interactive(document(INTERVIEW))
    best = neighbors.rank(encoded)[:3]
    print("Interview", [(c.id, round(score, 4)) for score, c in best], client.times[-1], "ms")
    assert 9 in [c.id for _, c in best]
    print("Top three", hits, "empty controls", controls, "retries", timeouts,
          "query median ms", median(client.times[:-1]))
    assert hits >= 4 and controls == len(CONTROLS)


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        run(Path(folder) / "evaluation.sqlite3")
