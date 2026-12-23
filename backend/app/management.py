"""Private review contracts, portfolio reads and versioned human decisions."""
from contextlib import closing, contextmanager
from datetime import date
from pathlib import Path
import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel, ConfigDict, Field

from .config import STAGES
from .contracts import Detail, Id, Write
from .db import connect
from .ideas import detail, now, reject

Score = Annotated[int, Field(ge=1, le=5)]
Priority = Literal["High", "Normal", "Low"]
Note = Annotated[str, Field(min_length=1, max_length=1500)]
NEXT = {"Submitted": "Under Review", "Under Review": "Shortlisted",
        "Shortlisted": "Pilot", "Pilot": "Implemented"}


class Evaluation(Write):
    expected_version: Id
    impact: Score
    feasibility: Score
    alignment: Score
    ease: Score
    priority: Priority
    rationale: Note


class Transition(Write):
    expected_version: Id
    target: Literal["Under Review", "Shortlisted", "Pilot", "Implemented", "Archived"]
    reason: Note | None = None
    pilot_owner_id: Id | None = None
    pilot_test: Note | None = None
    review_on: str | None = Field(default=None, max_length=10)
    outcome: Note | None = None


class Criteria(BaseModel):
    impact: int
    feasibility: int
    alignment: int
    ease: int
    total: int
    priority: Priority


class Saved(Criteria):
    reviewer: str
    rationale: str
    updated_at: str


class Decision(BaseModel):
    status: str
    actor: str
    created_at: str
    private_note: str | None


class Person(BaseModel):
    id: int
    name: str


class Review(BaseModel):
    idea: Detail
    version: int
    evaluation: Saved | None
    decisions: list[Decision]
    next_stages: list[str]
    owners: list[Person]
    pilot_owner: str | None
    pilot_test: str | None
    review_on: str | None
    outcome: str | None


class QueueRow(BaseModel):
    id: int
    title: str
    status: str
    category: str
    department: str
    author: str
    created_at: str
    is_author: bool
    evaluation: Criteria | None
    pilot_owner: str | None
    review_on: str | None


class QueueFilter(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    q: str = Field(default="", max_length=200)
    status: str | None = None
    department_id: Id | None = None
    category_id: Id | None = None
    priority: Literal["High", "Normal", "Low", "unscored"] | None = None
    sort: Literal["queue", "priority", "score", "stage", "author", "newest"] = "queue"


class Group(Person):
    count: int


class Activity(BaseModel):
    idea_id: int
    title: str
    actor: str
    event: str
    created_at: str


class Portfolio(BaseModel):
    total: int
    contributors: int
    evaluated: int
    stages: dict[str, int]
    categories: list[Group]
    departments: list[Group]
    activity: list[Activity]


def analytics(db: sqlite3.Connection) -> Portfolio:
    total, contributors = db.execute("SELECT count(*),count(DISTINCT author_id) FROM ideas").fetchone()
    counts = dict(db.execute("SELECT status,count(*) FROM ideas GROUP BY status"))
    categories = db.execute("""SELECT c.id,c.name,count(i.id) AS count FROM categories c
                             LEFT JOIN ideas i ON i.category_id=c.id GROUP BY c.id ORDER BY c.id""")
    departments = db.execute("""SELECT d.id,d.name,count(i.id) AS count FROM departments d
                              LEFT JOIN ideas i ON i.department_id=d.id GROUP BY d.id ORDER BY d.id""")
    activity = db.execute("""
        WITH events AS (
            SELECT id,idea_id,actor_id,to_status AS event,created_at,0 AS source FROM status_history
            UNION ALL
            SELECT id,idea_id,author_id,'Commented',created_at,1 FROM comments
        )
        SELECT e.idea_id,i.title,u.display_name AS actor,e.event,e.created_at
        FROM events e JOIN ideas i ON i.id=e.idea_id JOIN users u ON u.id=e.actor_id
        ORDER BY e.created_at DESC,e.source DESC,e.id DESC LIMIT 8""")
    return Portfolio(total=total, contributors=contributors,
                     evaluated=db.execute("SELECT count(*) FROM evaluations").fetchone()[0],
                     stages={s: counts.get(s, 0) for s in STAGES},
                     categories=[Group(**r) for r in categories], departments=[Group(**r) for r in departments],
                     activity=[Activity(**r) for r in activity])


SCORES = """e.impact,e.feasibility,e.alignment,e.ease,e.priority,
            (e.impact+e.feasibility+e.alignment+e.ease) AS total"""
STAGE_ORDER = "CASE i.status " + " ".join(f"WHEN '{s}' THEN {n}" for n, s in enumerate(STAGES)) + " END"
SORT = {
    "queue": "CASE WHEN i.status='Submitted' THEN 0 WHEN i.status='Under Review' AND e.idea_id IS NULL THEN 1 ELSE 2 END",
    "stage": STAGE_ORDER,
    "priority": "CASE e.priority WHEN 'High' THEN 1 WHEN 'Normal' THEN 2 WHEN 'Low' THEN 3 ELSE 4 END,total DESC",
    "score": "total DESC", "author": "u.display_name COLLATE NOCASE", "newest": "i.created_at DESC",
}


def queue(db: sqlite3.Connection, actor: int, filters: QueueFilter) -> list[QueueRow]:
    if filters.status and filters.status not in STAGES:
        reject(422, "Choose a valid stage.")
    clauses = ["1"]
    params = {"actor": actor}
    for column in ("status", "department_id", "category_id"):
        value = getattr(filters, column)
        if value is not None:
            clauses.append(f"i.{column}=:{column}")
            params[column] = value
    if filters.priority == "unscored":
        clauses.append("e.idea_id IS NULL")
    elif filters.priority:
        clauses.append("e.priority=:priority")
        params["priority"] = filters.priority
    db.create_function("casefold", 1, str.casefold)
    for n, word in enumerate(dict.fromkeys(filters.q.casefold().split())):
        clauses.append(f"instr(casefold(i.title||' '||u.display_name||' '||i.problem||' '||i.solution||' '||i.benefits),:term{n})>0")
        params[f"term{n}"] = word

    rows = db.execute(f"""
        SELECT i.id,i.title,i.status,i.created_at,i.author_id=:actor AS is_author,
               c.name AS category,d.name AS department,u.display_name AS author,
               o.display_name AS pilot_owner,i.review_on,{SCORES}
        FROM ideas i JOIN categories c ON c.id=i.category_id JOIN departments d ON d.id=i.department_id
        JOIN users u ON u.id=i.author_id LEFT JOIN evaluations e ON e.idea_id=i.id
        LEFT JOIN users o ON o.id=i.pilot_owner_id
        WHERE {" AND ".join(clauses)} ORDER BY {SORT[filters.sort]},i.created_at,i.id""", params)
    return [QueueRow(**r, evaluation=Criteria(**r) if r["total"] is not None else None) for r in rows]


def review(db: sqlite3.Connection, actor: int, idea_id: int) -> Review:
    idea = detail(db, actor, idea_id)
    info = db.execute("""SELECT i.version,o.display_name AS pilot_owner,i.pilot_test,i.review_on,i.outcome
                         FROM ideas i LEFT JOIN users o ON o.id=i.pilot_owner_id WHERE i.id=?""", (idea_id,)).fetchone()
    saved = db.execute(f"""SELECT {SCORES},e.rationale,e.updated_at,u.display_name AS reviewer FROM evaluations e
                           JOIN users u ON u.id=e.reviewer_id WHERE e.idea_id=?""", (idea_id,)).fetchone()
    decisions = db.execute("""SELECT h.to_status AS status,u.display_name AS actor,h.private_note,h.created_at
                              FROM status_history h JOIN users u ON u.id=h.actor_id
                              WHERE h.idea_id=? ORDER BY h.id DESC""", (idea_id,))
    owners = db.execute("SELECT id,display_name AS name FROM users ORDER BY display_name")
    targets = []
    if not idea.is_author and idea.status in NEXT:
        if idea.status != "Under Review" or saved:
            targets.append(NEXT[idea.status])
        targets.append("Archived")
    return Review(**info, idea=idea, evaluation=Saved(**saved) if saved else None, next_stages=targets,
                  owners=[Person(**r) for r in owners], decisions=[Decision(**r) for r in decisions])


def current(db: sqlite3.Connection, actor: int, idea_id: int, version: int) -> str:
    row = db.execute("SELECT author_id,status,version FROM ideas WHERE id=?", (idea_id,)).fetchone()
    if not row:
        reject(404, "Idea not found.")
    if row["author_id"] == actor:
        reject(403, "Another manager must review your proposal.")
    if row["version"] != version:
        reject(409, "This review has changed. Reload the latest version before saving.")
    return row["status"]


def evaluate(db: sqlite3.Connection, actor: int, idea_id: int, data: Evaluation):
    if current(db, actor, idea_id, data.expected_version) != "Under Review":
        reject(409, "Scorecards can only be edited during review.")
    stamp = now()
    db.execute("""
        INSERT INTO evaluations (idea_id,reviewer_id,impact,feasibility,alignment,ease,priority,rationale,updated_at)
        VALUES (:idea_id,:actor,:impact,:feasibility,:alignment,:ease,:priority,:rationale,:stamp)
        ON CONFLICT(idea_id) DO UPDATE SET reviewer_id=excluded.reviewer_id,impact=excluded.impact,
            feasibility=excluded.feasibility,alignment=excluded.alignment,ease=excluded.ease,
            priority=excluded.priority,rationale=excluded.rationale,updated_at=excluded.updated_at""",
        {**data.model_dump(), "idea_id": idea_id, "actor": actor, "stamp": stamp})
    db.execute("UPDATE ideas SET version=version+1,updated_at=? WHERE id=?", (stamp, idea_id))


def transition(db: sqlite3.Connection, actor: int, idea_id: int, data: Transition):
    stage = current(db, actor, idea_id, data.expected_version)
    target = data.target
    if stage not in NEXT or target not in (NEXT[stage], "Archived"):
        reject(409, "This stage change is not allowed.")
    if target == "Shortlisted" and not db.execute("SELECT 1 FROM evaluations WHERE idea_id=?", (idea_id,)).fetchone():
        reject(409, "Save a complete human evaluation before shortlisting.")
    fields = {"Shortlisted": {"reason"}, "Archived": {"reason"}, "Pilot": {"pilot_owner_id","pilot_test","review_on"},
              "Implemented": {"outcome"}, "Under Review": set()}[target]
    supplied = set(data.model_dump(exclude_none=True)) - {"target", "expected_version"}
    if supplied != fields:
        reject(422, "Provide the required details for this decision.")
    if target == "Pilot":
        if not db.execute("SELECT 1 FROM users WHERE id=?", (data.pilot_owner_id,)).fetchone():
            reject(422, "Select a pilot owner.", "pilot_owner_id")
        try:
            day = date.fromisoformat(data.review_on)
            if day.isoformat() != data.review_on:
                raise ValueError
        except ValueError:
            reject(422, "Choose a valid review date.", "review_on")
        db.execute("UPDATE ideas SET pilot_owner_id=?,pilot_test=?,review_on=? WHERE id=?",
                   (data.pilot_owner_id, data.pilot_test, data.review_on, idea_id))
    if target == "Implemented":
        db.execute("UPDATE ideas SET outcome=? WHERE id=?", (data.outcome, idea_id))
    stamp = now()
    db.execute("UPDATE ideas SET status=?,updated_at=?,version=version+1 WHERE id=?", (target,stamp,idea_id))
    db.execute("""INSERT INTO status_history(idea_id,actor_id,from_status,to_status,private_note,created_at)
                  VALUES (?,?,?,?,?,?)""", (idea_id,actor,stage,target,data.reason or data.pilot_test or data.outcome,stamp))


def require_manager(key: Annotated[str | None, Header(alias="X-Demo-Persona")] = None):
    if key != "manager":
        reject(403, "Innovation Manager required.")


def management_routes(path: Path) -> APIRouter:
    router = APIRouter(prefix="/api/management", dependencies=[Depends(require_manager)])

    @contextmanager
    def session(write=False):
        with closing(connect(path, readonly=not write)) as db, db:
            # Lock before checking versions so two writers cannot both pass the same check.
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            actor = db.execute("SELECT id FROM users WHERE persona_key='manager' AND role='Innovation Manager'").fetchone()
            if not actor:
                reject(403, "Manager persona unavailable.")
            yield db, actor["id"]

    @router.get("/analytics")
    def portfolio() -> Portfolio:
        with session() as (db, _):
            return analytics(db)

    @router.get("/ideas")
    def records(filters: Annotated[QueueFilter, Query()]) -> list[QueueRow]:
        with session() as (db, actor):
            return queue(db, actor, filters)

    @router.get("/ideas/{idea_id}")
    def read(idea_id: Id) -> Review:
        with session() as (db, actor):
            return review(db, actor, idea_id)

    @router.put("/ideas/{idea_id}/evaluation")
    def score(idea_id: Id, payload: Evaluation) -> Review:
        with session(write=True) as (db, actor):
            evaluate(db, actor, idea_id, payload)
            return review(db, actor, idea_id)

    @router.post("/ideas/{idea_id}/transitions")
    def move(idea_id: Id, payload: Transition) -> Review:
        with session(write=True) as (db, actor):
            transition(db, actor, idea_id, payload)
            return review(db, actor, idea_id)

    return router
