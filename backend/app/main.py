"""Local Innovation Hub API. Persona selection is for demonstration only."""
from contextlib import asynccontextmanager, closing
from pathlib import Path
import sqlite3
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .config import STAGES, database_path
from .ai_routes import ai_routes
from .contributions import contribution_routes
from .db import connect, initialize
from .embeddings import Index, Ollama
from .groq_ai import AIError, Groq
from .management import management_routes


class Lookup(BaseModel):
    id: int
    name: str


class Persona(BaseModel):
    key: Literal["employee", "manager"]
    name: str
    role: str
    department: str


class Bootstrap(BaseModel):
    fictional: bool
    active: Persona
    personas: list[Persona]
    departments: list[Lookup]
    categories: list[Lookup]
    stages: tuple[str, ...]


class IdeaPreview(BaseModel):
    id: int
    title: str
    author: str
    department: str
    category: str
    status: str


class ChallengePreview(BaseModel):
    id: int
    title: str
    objective: str
    status: str
    submissions: int


class Preview(BaseModel):
    ideas: int
    contributors: int
    recent: list[IdeaPreview]
    challenges: list[ChallengePreview]


def create_app(path: Path, *, indexing=True, client=None, groq=None) -> FastAPI:
    index = Index(path, client or Ollama())

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        initialize(path)
        if indexing:
            index.schedule()
        try:
            yield
        finally:
            index.pool.shutdown(wait=False, cancel_futures=True)

    api = FastAPI(title="Innovation Hub", version="0.6.0", lifespan=lifespan,
                  docs_url=None, redoc_url=None)
    api.include_router(contribution_routes(path, index, indexing))
    api.include_router(management_routes(path))
    api.include_router(ai_routes(path, groq if groq is not None else Groq()))

    @api.exception_handler(AIError)
    async def ai_unavailable(request, exc):
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
        return JSONResponse({"code": "ai_unavailable", "message": str(exc)}, status_code=exc.status, headers=headers)

    @api.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        # Never echo the submitted payload, including unexpected identity fields.
        fields = {}
        for issue in exc.errors():
            name = str(issue["loc"][-1])
            fields[name] = issue["msg"].replace("String should have", "Enter")
        return JSONResponse({"code": "invalid_input", "message": "Please check the highlighted fields.",
                             "field_errors": fields}, status_code=422)

    @api.exception_handler(HTTPException)
    async def rejected(request, exc):
        error = exc.detail if isinstance(exc.detail, dict) else {"message": exc.detail}
        code = {403: "forbidden", 404: "not_found", 409: "conflict", 422: "invalid_input"}
        return JSONResponse({"code": code.get(exc.status_code, "unavailable"), **error},
                            status_code=exc.status_code)

    @api.middleware("http")
    async def no_store(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @api.exception_handler(sqlite3.Error)
    async def unavailable(request, exc):
        return JSONResponse({"detail": "Local database unavailable"}, status_code=503)

    def persona(x_demo_persona: Annotated[str, Header()] = "employee") -> str:
        if x_demo_persona not in {"employee", "manager"}:
            raise HTTPException(403, "Unknown demo persona")
        return x_demo_persona

    @api.get("/api/health")
    def health() -> dict[str, str]:
        with closing(connect(path, readonly=True)) as db:
            if not db.execute("SELECT 1 FROM demo_seed WHERE version=1").fetchone():
                raise HTTPException(503, "Demo data unavailable")
        return {"status": "ok", "database": "ready"}

    @api.get("/api/bootstrap")
    def bootstrap(key: str = Depends(persona)) -> Bootstrap:
        with closing(connect(path, readonly=True)) as db:
            people = [Persona(**row) for row in db.execute("""
                SELECT persona_key AS key,display_name AS name,role,d.name AS department
                FROM users u JOIN departments d ON u.department_id=d.id
                WHERE persona_key IS NOT NULL ORDER BY u.id""")]
            active = next((person for person in people if person.key == key), None)
            if not active:
                raise HTTPException(403, "Unknown demo persona")
            return Bootstrap(fictional=True, active=active, personas=people, stages=STAGES,
                             departments=[Lookup(**r) for r in db.execute("SELECT * FROM departments ORDER BY id")],
                             categories=[Lookup(**r) for r in db.execute("SELECT * FROM categories ORDER BY id")])

    @api.get("/api/preview", dependencies=[Depends(persona)])
    def preview() -> Preview:
        with closing(connect(path, readonly=True)) as db:
            ideas, contributors = db.execute("SELECT count(*),count(DISTINCT author_id) FROM ideas").fetchone()
            recent = db.execute("""
                SELECT i.id,i.title,u.display_name AS author,d.name AS department,c.name AS category,i.status
                FROM ideas i JOIN users u ON u.id=i.author_id
                JOIN departments d ON d.id=i.department_id JOIN categories c ON c.id=i.category_id
                ORDER BY i.updated_at DESC,i.id DESC LIMIT 5""")
            challenges = db.execute("""
                SELECT c.id,c.title,c.objective,c.status,count(i.id) AS submissions
                FROM challenges c LEFT JOIN ideas i ON c.id=i.challenge_id
                GROUP BY c.id ORDER BY c.id""")
            return Preview(ideas=ideas, contributors=contributors,
                           recent=[IdeaPreview(**r) for r in recent],
                           challenges=[ChallengePreview(**r) for r in challenges])

    @api.get("/api/management/preview")
    def manager_preview(key: str = Depends(persona)) -> dict[str, int]:
        if key != "manager":
            raise HTTPException(403, "Innovation Manager required")
        with closing(connect(path, readonly=True)) as db:
            if not db.execute("SELECT 1 FROM users WHERE persona_key=? AND role='Innovation Manager'",
                              (key,)).fetchone():
                raise HTTPException(403, "Manager persona unavailable")
            return {"evaluations": db.execute("SELECT count(*) FROM evaluations").fetchone()[0]}

    return api


app = create_app(database_path())
