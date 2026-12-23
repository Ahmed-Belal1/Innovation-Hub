"""Read models and transaction-scoped idea actions shared by both personas."""
from datetime import datetime, timezone
import sqlite3

from fastapi import HTTPException

from .config import STAGES
from .contracts import Challenge, Comment, Detail, Filters, History, IdeaCard, Results, Submission, Vote


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def reject(status: int, message: str, field: str | None = None):
    raise HTTPException(status, {"message": message, "field_errors": {field: message} if field else {}})


def actor_id(db: sqlite3.Connection, key: str | None) -> int:
    row = db.execute("SELECT id FROM users WHERE persona_key IN ('employee','manager') AND persona_key=?",
                     (key,)).fetchone()
    if not row:
        reject(403, "Choose a valid demo persona.")
    return row["id"]


def challenges(db: sqlite3.Connection, challenge_id: int | None = None) -> list[Challenge]:
    rows = db.execute("""
        SELECT c.id,c.title,c.description,c.objective,c.status,c.category_id,k.name AS category,
               (SELECT count(*) FROM ideas WHERE challenge_id=c.id) AS submissions
        FROM challenges c JOIN categories k ON k.id=c.category_id
        WHERE ? IS NULL OR c.id=? ORDER BY c.id""", (challenge_id, challenge_id))
    return [Challenge(**r) for r in rows]


def challenge(db: sqlite3.Connection, key: int) -> Challenge:
    matches = challenges(db, key)
    if not matches:
        reject(404, "Challenge not found.")
    return matches[0]


# Correlated counts avoid multiplying votes by the number of comments.
CARD = """
    SELECT i.id,i.title,i.problem,i.solution,i.benefits,i.status,i.created_at,i.challenge_id,
           i.author_id=:viewer AS is_author, i.status IN ('Archived','Implemented') AS read_only,
           u.display_name AS author,d.name AS department,k.name AS category,
           (SELECT count(*) FROM votes WHERE idea_id=i.id) AS votes,
           EXISTS(SELECT 1 FROM votes WHERE idea_id=i.id AND user_id=:viewer) AS has_voted,
           (SELECT count(*) FROM comments WHERE idea_id=i.id) AS comment_count
    FROM ideas i JOIN users u ON u.id=i.author_id
    JOIN departments d ON d.id=i.department_id JOIN categories k ON k.id=i.category_id
"""
ORDER = {"newest": "i.created_at DESC,i.id DESC", "oldest": "i.created_at,i.id",
         "most_upvoted": "votes DESC,i.created_at DESC,i.id DESC"}


def card(row: sqlite3.Row) -> IdeaCard:
    text = " ".join(row["problem"].split())
    excerpt = text if len(text) <= 150 else text[:147].rsplit(" ", 1)[0] + "…"
    return IdeaCard(**row, excerpt=excerpt)


def scope(viewer: int, filters: Filters):
    if filters.status is not None and filters.status not in STAGES:
        reject(422, "Choose an existing stage.", "status")
    clauses = ["1"]
    args = {"viewer": viewer, "limit": filters.limit, "offset": (filters.page - 1) * filters.limit}
    for column in ("category_id", "department_id", "challenge_id", "status"):
        value = getattr(filters, column)
        if value is not None:
            clauses.append(f"i.{column}=:{column}")
            args[column] = value
    if filters.mine:
        clauses.append("i.author_id=:viewer")
    return clauses, args


def search(db: sqlite3.Connection, viewer: int, filters: Filters) -> Results:
    clauses, args = scope(viewer, filters)
    if filters.q:
        db.create_function("casefold", 1, str.casefold)
        for n, term in enumerate(dict.fromkeys(filters.q.casefold().split())):
            clauses.append(f"instr(casefold(i.title||' '||i.problem||' '||i.solution||' '||i.benefits),:term{n})>0")
            args[f"term{n}"] = term
    where = " WHERE " + " AND ".join(clauses)
    total = db.execute("SELECT count(*) FROM ideas i" + where, args).fetchone()[0]
    rows = db.execute(CARD + where + " ORDER BY " + ORDER[filters.sort] + " LIMIT :limit OFFSET :offset", args)
    return Results(total=total, page=filters.page, limit=filters.limit, items=[card(row) for row in rows])


def detail(db: sqlite3.Connection, viewer: int, idea_id: int) -> Detail:
    row = db.execute(CARD + " WHERE i.id=:id", {"viewer": viewer, "id": idea_id}).fetchone()
    if not row:
        reject(404, "Idea not found.")
    comments = db.execute("""
        SELECT c.id,u.display_name AS author,c.body,c.created_at FROM comments c
        JOIN users u ON c.author_id=u.id WHERE idea_id=? ORDER BY c.created_at,c.id""", (idea_id,))
    history = db.execute("""
        SELECT h.to_status AS status,u.display_name AS actor,h.created_at FROM status_history h
        JOIN users u ON h.actor_id=u.id WHERE idea_id=? ORDER BY h.created_at,h.id""", (idea_id,))
    return Detail(**card(row).model_dump(), problem=row["problem"], solution=row["solution"],
                  benefits=row["benefits"], comments=[Comment(**r) for r in comments],
                  history=[History(**r) for r in history],
                  challenge=challenge(db, row["challenge_id"]) if row["challenge_id"] else None)


def submit(db: sqlite3.Connection, actor: int, data: Submission) -> tuple[Detail, bool]:
    """The caller holds an IMMEDIATE transaction through the replay check and inserts."""
    previous = db.execute("""SELECT id,title,problem,solution,benefits,department_id,category_id,challenge_id
                          FROM ideas WHERE author_id=? AND submission_token=?""",
                          (actor, data.submission_token)).fetchone()
    if previous:
        fields = data.model_dump(exclude={"submission_token"})
        if any(previous[field] != value for field, value in fields.items()):
            reject(409, "This draft was already submitted with different content. Check My Ideas.")
        return detail(db, actor, previous["id"]), False
    for table, field in (("categories", "category_id"), ("departments", "department_id")):
        if not db.execute(f"SELECT 1 FROM {table} WHERE id=?", (getattr(data, field),)).fetchone():
            reject(422, "Choose an option from the list.", field)
    if data.challenge_id is not None:
        link = db.execute("SELECT status FROM challenges WHERE id=?", (data.challenge_id,)).fetchone()
        if not link or link["status"] != "Open":
            reject(409, "Select an open challenge or remove the link.", "challenge_id")

    timestamp = now()
    result = db.execute("""
        INSERT INTO ideas (title,problem,solution,benefits,department_id,category_id,challenge_id,
                           submission_token,author_id,status,created_at,updated_at)
        VALUES (:title,:problem,:solution,:benefits,:department_id,:category_id,:challenge_id,
                :submission_token,:actor,'Submitted',:stamp,:stamp)""",
        {**data.model_dump(), "actor": actor, "stamp": timestamp})
    idea_id = result.lastrowid
    db.execute("""INSERT INTO status_history(idea_id,actor_id,to_status,created_at)
                VALUES (?,?,'Submitted',?)""", (idea_id, actor, timestamp))
    # Persist a retry marker atomically. Inference runs only after commit.
    db.execute("INSERT INTO idea_embeddings(idea_id,state) VALUES (?,'pending')", (idea_id,))
    return detail(db, actor, idea_id), True


def editable(db: sqlite3.Connection, idea_id: int) -> int:
    row = db.execute("SELECT status,author_id FROM ideas WHERE id=?", (idea_id,)).fetchone()
    if not row:
        reject(404, "Idea not found.")
    if row["status"] in ("Implemented", "Archived"):
        reject(409, "This idea is read-only.")
    return row["author_id"]


def vote(db: sqlite3.Connection, actor: int, idea_id: int, enabled: bool) -> Vote:
    if editable(db, idea_id) == actor:
        reject(403, "You cannot vote on your own idea.")
    if enabled:
        db.execute("""INSERT INTO votes(idea_id,user_id,created_at) VALUES(?,?,?)
                     ON CONFLICT(idea_id,user_id) DO NOTHING""", (idea_id, actor, now()))
    else:
        db.execute("DELETE FROM votes WHERE idea_id=? AND user_id=?", (idea_id, actor))
    count = db.execute("SELECT count(*) FROM votes WHERE idea_id=?", (idea_id,)).fetchone()[0]
    return Vote(votes=count, has_voted=enabled)


def comment(db: sqlite3.Connection, actor: int, idea_id: int, body: str) -> Comment:
    editable(db, idea_id)
    timestamp = now()
    result = db.execute("INSERT INTO comments(idea_id,author_id,body,created_at) VALUES(?,?,?,?)",
                        (idea_id, actor, body, timestamp))
    author = db.execute("SELECT display_name FROM users WHERE id=?", (actor,)).fetchone()[0]
    return Comment(id=result.lastrowid, body=body, created_at=timestamp, author=author)
