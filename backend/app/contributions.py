"""HTTP boundary for shared idea and challenge actions."""
from contextlib import closing, contextmanager
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Body, Header, Query, Request, Response

from . import ideas, retrieval
from .contracts import (Challenge, Comment, Detail, Draft, Filters, Id, NewComment, Recommendations,
                        Results, Submission, Vote, Write)
from .db import connect
from .embeddings import Index, Unavailable

PersonaHeader = Annotated[str | None, Header(alias="X-Demo-Persona")]


def contribution_routes(path: Path, index: Index, indexing: bool) -> APIRouter:
    router = APIRouter(prefix="/api")

    @contextmanager
    def session(key: str | None, *, write: bool = False):
        with closing(connect(path, readonly=not write)) as db, db:
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            if key is None and not write:
                key = "employee"
            yield db, ideas.actor_id(db, key)

    @router.get("/ideas")
    def browse(filters: Annotated[Filters, Query()], key: PersonaHeader = None) -> Results:
        with session(key) as (db, viewer):
            if filters.mode == "keyword" or not filters.q:
                return ideas.search(db, viewer, filters)
            pool = retrieval.candidates(db, index, viewer, filters)
        try:
            return retrieval.semantic(index, pool, filters)
        except Unavailable:
            with session(key) as (db, viewer):
                result = ideas.search(db, viewer, filters)
            result.coverage = pool.coverage
            result.fallback = "unavailable" if pool.rows else "index"
            return result

    @router.post("/ideas/similar")
    def similar(draft: Draft, key: PersonaHeader = None) -> Recommendations:
        if not key:
            ideas.reject(403, "Choose a valid demo persona.")
        with session(key) as (db, viewer):
            pool = retrieval.candidates(db, index, viewer)
        return retrieval.similar(index, pool, draft)

    @router.get("/ideas/{idea_id}/related")
    def related(idea_id: Id, key: PersonaHeader = None) -> Recommendations:
        with session(key) as (db, viewer):
            return retrieval.related(db, index, viewer, idea_id)

    @router.post("/ideas/index/retry", status_code=202)
    def retry(key: PersonaHeader = None, body: Annotated[Write | None, Body()] = None):
        if not key:
            ideas.reject(403, "Choose a valid demo persona.")
        with session(key):
            if not indexing:
                ideas.reject(503, "Indexing unavailable.")
        index.schedule()
        return {"state": "pending"}

    @router.get("/ideas/{idea_id}")
    def get_idea(idea_id: Id, key: PersonaHeader = None) -> Detail:
        with session(key) as (db, viewer):
            return ideas.detail(db, viewer, idea_id)

    @router.post("/ideas", status_code=201)
    def submit(payload: Submission, response: Response, key: PersonaHeader = None) -> Detail:
        with session(key, write=True) as (db, actor):
            result, created = ideas.submit(db, actor, payload)
        if indexing and created:
            index.schedule(result.id)
        response.status_code = 201 if created else 200
        return result

    @router.put("/ideas/{idea_id}/vote")
    @router.delete("/ideas/{idea_id}/vote")
    def upvote(request: Request, idea_id: Id, key: PersonaHeader = None,
               body: Annotated[Write | None, Body()] = None) -> Vote:
        with session(key, write=True) as (db, actor):
            return ideas.vote(db, actor, idea_id, request.method == "PUT")

    @router.post("/ideas/{idea_id}/comments", status_code=201)
    def comment(idea_id: Id, payload: NewComment, key: PersonaHeader = None) -> Comment:
        with session(key, write=True) as (db, actor):
            return ideas.comment(db, actor, idea_id, payload.body)

    @router.get("/challenges")
    def directory(key: PersonaHeader = None) -> list[Challenge]:
        with session(key) as (db, _):
            return ideas.challenges(db)

    @router.get("/challenges/{challenge_id}")
    def get_challenge(challenge_id: Id, key: PersonaHeader = None) -> Challenge:
        with session(key) as (db, _):
            return ideas.challenge(db, challenge_id)

    return router
