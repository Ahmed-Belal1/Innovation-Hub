"""Rank only compatible, eligible public proposals. Query and draft text is transient."""
from dataclasses import dataclass
import math
import sqlite3

from . import ideas
from .contracts import Coverage, Filters, IdeaCard, Recommendations, Results
from .embeddings import Index, SOURCE, Unavailable, document, query

# Small fictional calibration set in backend/tests/retrieval_cases.py.
# Only for query-to-document search. Document neighbors are exploratory.
SEARCH_FLOOR = 0.61


@dataclass
class Candidates:
    coverage: Coverage
    rows: list[tuple[IdeaCard, list[float]]]

    def rank(self, reference: list[float]):
        scored = [(math.sumprod(reference, v), card) for card, v in self.rows]
        return sorted(scored, key=lambda item: (-item[0], item[1].id))

    def recommendations(self, reference=None, state="ready"):
        items = [card for _, card in self.rank(reference)[:3]] if reference else []
        if not self.rows and self.coverage.eligible and state == "ready":
            state = "unavailable"
        return Recommendations(items=items, coverage=self.coverage, state=state)


def candidates(db: sqlite3.Connection, index: Index, viewer: int, filters=None, exclude=None):
    clauses, args = ideas.scope(viewer, filters or Filters())
    if filters is None:
        clauses.append("i.status!='Archived'")
    if exclude is not None:
        clauses.append("i.id!=:exclude")
        args["exclude"] = exclude
    # Keep public card construction separate from all internal embedding fields.
    records = db.execute("SELECT c.*,e.* FROM (" + ideas.CARD + " WHERE " + " AND ".join(clauses)
                         + ") c LEFT JOIN idea_embeddings e ON e.idea_id=c.id", args).fetchall()
    usable = [(ideas.card(row), v) for row in records if (v := index.vector(row)) is not None]
    return Candidates(Coverage(indexed=len(usable), eligible=len(records)), usable)


def semantic(index: Index, pool: Candidates, filters: Filters) -> Results:
    matches = []
    if pool.rows:
        reference = index.interactive(query(filters.q))
        matches = [c for score, c in pool.rank(reference) if score >= SEARCH_FLOOR]
    elif pool.coverage.eligible:
        raise Unavailable("index")
    offset = (filters.page - 1) * filters.limit
    return Results(items=matches[offset:offset + filters.limit], total=len(matches), page=filters.page,
                   limit=filters.limit, effective_mode="semantic", coverage=pool.coverage)


def similar(index, pool, draft):
    if not pool.rows:
        return pool.recommendations()
    try:
        vector = index.interactive(document(draft.model_dump()))
    except Unavailable:
        return pool.recommendations(state="unavailable")
    return pool.recommendations(vector)


def related(db, index, viewer, idea_id):
    source = db.execute(SOURCE + " WHERE i.id=?", (idea_id,)).fetchone()
    if not source:
        ideas.reject(404, "Idea not found.")
    pool = candidates(db, index, viewer, exclude=idea_id)
    if vector := index.vector(source):
        return pool.recommendations(vector)
    return pool.recommendations(state="pending" if source["state"] == "pending" else "unavailable")
