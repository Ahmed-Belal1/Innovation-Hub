"""Explicit AI actions and role-scoped snapshots. No inference inside transactions."""
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path

from fastapi import APIRouter, Depends
from pydantic import ValidationError

from .ai_contracts import AIView, Analysis, CategoryDraft, Evidence, Generate, PortfolioInsights, SavedAI, SuggestedCategory
from .contracts import Id
from .db import connect
from .embeddings import FIELDS
from .groq_ai import AIError, Groq, PROMPT_VERSION, SCHEMA_VERSION
from .ideas import actor_id, now, reject
from .management import require_manager
from .contributions import PersonaHeader


def category_input(db, draft):
    return {**{field: draft[field] for field in FIELDS},
            "categories": [dict(row) for row in db.execute("SELECT id,name FROM categories ORDER BY id")]}


def analysis_input(db, idea_id):
    row = db.execute("""
        SELECT i.id,i.title,i.problem,i.solution,i.benefits,k.name AS category,c.objective AS challenge
        FROM ideas i JOIN categories k ON k.id=i.category_id
        LEFT JOIN challenges c ON c.id=i.challenge_id WHERE i.id=?
    """, (idea_id,)).fetchone()
    if not row:
        reject(404, "Idea not found.")
    return dict(row)


def portfolio_input(db):
    rows = db.execute("""
        SELECT i.id,i.title,substr(i.problem,1,250) AS problem,substr(i.solution,1,250) AS solution,
               k.name AS category,d.name AS department,i.status
        FROM ideas i JOIN departments d ON d.id=i.department_id JOIN categories k ON k.id=i.category_id
        WHERE i.status!='Archived' ORDER BY i.created_at DESC,i.id DESC LIMIT 30
    """).fetchall()
    total = db.execute("SELECT count(*) FROM ideas WHERE status!='Archived'").fetchone()[0]
    return {"ideas": [dict(row) for row in rows]}, total


def names_in(db):
    return tuple(row[0] for row in db.execute("SELECT display_name FROM users"))


def fingerprint(kind, source, eligible):
    return sha256(json.dumps([kind, source, eligible], ensure_ascii=False, sort_keys=True).encode()).hexdigest()


class Snapshot:
    def __init__(self, path, provider, kind, idea_id=None):
        self.path = path
        self.provider = provider
        self.kind = kind
        self.idea_id = idea_id
        self.schema = Analysis if kind == "analysis" else PortfolioInsights
        with closing(connect(path, readonly=True)) as db, db:
            db.execute("BEGIN")
            if not db.execute("SELECT 1 FROM users WHERE persona_key='manager' AND role='Innovation Manager'").fetchone():
                reject(403, "Manager persona unavailable.")
            self.source, self.eligible = (analysis_input(db, idea_id), 1) if idea_id else portfolio_input(db)
            self.names = names_in(db)
        self.digest = fingerprint(kind, self.source, self.eligible)

    def read(self):
        with closing(connect(self.path, readonly=True)) as db:
            rows = db.execute("""
                SELECT *, input_hash=? AND model=? AND prompt_version=? AND schema_version=? AS fresh
                FROM ai_results WHERE kind=? AND idea_id IS ? ORDER BY fresh DESC,created_at DESC,id DESC
            """, (self.digest, self.provider.model, PROMPT_VERSION, SCHEMA_VERSION,
                  self.kind, self.idea_id)).fetchall()
        for row in rows:
            try:
                cached = json.loads(row["validated_json"])
                cached["result"] = self.schema.model_validate(cached["result"])
                return SavedAI(model=row["model"], created_at=row["created_at"], stale=not row["fresh"], **cached)
            except (ValidationError, ValueError, TypeError, KeyError):
                continue
        return None

    def generate(self, refresh):
        saved = self.read()
        if saved and not saved.stale and not refresh:
            return saved
        if not self.eligible:
            raise AIError(422, "Add an active idea before generating portfolio insights.")
        result = self.provider.generate(self.kind, self.source, names=self.names)
        evidence = []
        if isinstance(result, PortfolioInsights):
            cited = {key for insight in result.insights for key in insight.idea_ids}
            evidence = [Evidence(id=row["id"], title=row["title"]) for row in self.source["ideas"] if row["id"] in cited]
        saved = SavedAI(model=self.provider.model, created_at=now(), stale=False, result=result,
                        analyzed=len(self.source["ideas"]) if self.kind == "portfolio" else 1,
                        eligible=self.eligible, evidence=evidence)
        with closing(connect(self.path)) as db, db:
            db.execute("""
                INSERT INTO ai_results (kind,idea_id,input_hash,model,prompt_version,schema_version,validated_json,created_at)
                VALUES (?,?,?,?,?,?,?,?)
                ON CONFLICT(kind,input_hash,model,prompt_version,schema_version) DO UPDATE SET
                    validated_json=excluded.validated_json,created_at=excluded.created_at
            """, (self.kind, self.idea_id, self.digest, saved.model, PROMPT_VERSION, SCHEMA_VERSION,
                  saved.model_dump_json(include={"result", "analyzed", "eligible", "evidence"}), saved.created_at))
        # A portfolio can change while Groq is answering.
        return Snapshot(self.path, self.provider, self.kind, self.idea_id).read()


def ai_routes(path: Path, provider: Groq) -> APIRouter:
    router = APIRouter(prefix="/api")
    manager = [Depends(require_manager)]
    analysis_route = "/management/ideas/{idea_id}/analysis"
    portfolio_route = "/management/portfolio-insights"

    @router.post("/ai/category")
    def category(payload: CategoryDraft, key: PersonaHeader = None) -> SuggestedCategory:
        with closing(connect(path, readonly=True)) as db:
            actor_id(db, key)
            source = category_input(db, payload.model_dump())
            names = names_in(db)
        result = provider.generate("category", source, names=names)
        return SuggestedCategory(**result.model_dump(), model=provider.model)

    @router.get(analysis_route, dependencies=manager)
    def analysis(idea_id: Id) -> AIView:
        return AIView(result=Snapshot(path, provider, "analysis", idea_id).read())

    @router.post(analysis_route, dependencies=manager)
    def generate_analysis(idea_id: Id, payload: Generate) -> AIView:
        return AIView(result=Snapshot(path, provider, "analysis", idea_id).generate(payload.refresh))

    @router.get(portfolio_route, dependencies=manager)
    def portfolio() -> AIView:
        return AIView(result=Snapshot(path, provider, "portfolio").read())

    @router.post(portfolio_route, dependencies=manager)
    def generate_portfolio(payload: Generate) -> AIView:
        return AIView(result=Snapshot(path, provider, "portfolio").generate(payload.refresh))

    return router
