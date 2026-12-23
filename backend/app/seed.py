"""Seed once in one transaction. No replace, truncate or updates on a repeat run."""
from datetime import datetime, timedelta, timezone
import sqlite3

from .config import STAGES
from .fixtures import (ARCHIVE_REASONS, AUTHORS, CATEGORIES, CHALLENGES,
                       DEPARTMENTS, IDEAS, MANAGER, PILOTS, SCORES, Idea)


def populate(db: sqlite3.Connection) -> None:
    now = datetime.now(timezone.utc).replace(microsecond=0)
    db.execute("INSERT INTO demo_seed VALUES(1, ?)", (now.isoformat(),))
    db.executemany("INSERT INTO departments VALUES(?, ?)", enumerate(DEPARTMENTS, 1))
    db.executemany("INSERT INTO categories VALUES(?, ?)", enumerate(CATEGORIES, 1))
    for i, name in enumerate(AUTHORS, 1):
        db.execute("INSERT INTO users VALUES(?, ?, 'Employee', ?, ?)",
                   (i, name, (i + 1) // 2, "employee" if i == 1 else None))
    db.execute("INSERT INTO users VALUES(?, 'Omar Nabil', 'Innovation Manager', 3, 'manager')",
               (MANAGER,))
    for i, row in enumerate(CHALLENGES, 1):
        db.execute("INSERT INTO challenges VALUES(?, ?, ?, ?, ?, ?)", (i, *row))
    for idea in IDEAS:
        insert_idea(db, idea, now)


def insert_idea(db: sqlite3.Connection, idea: Idea, now: datetime) -> None:
    created = now - timedelta(days=idea.age_days, minutes=idea.id * 7)
    key = idea.id
    score = SCORES.get(key)
    test, outcome = PILOTS.get(key, (None, None))
    review = now + timedelta(days=7 + key % 5) if not outcome else created + timedelta(days=18)
    # Dates are offsets since submission. An evaluation precedes shortlisting.
    if key in ARCHIVE_REASONS:
        events = [(0, "Submitted"), (2, "Under Review"), (6, "Archived")]
    else:
        events = list(zip((0, 2, 6, 9, 18), STAGES[:STAGES.index(idea.stage) + 1]))
    last_day = max(events[-1][0], 4 if score else 0)
    db.execute("""INSERT INTO ideas
        (id, author_id, department_id, category_id, challenge_id, title, problem, solution,
         benefits, status, submission_token, version, created_at, updated_at,
         pilot_owner_id, pilot_test, review_on, outcome)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (key, idea.author, (idea.author + 1) // 2, idea.category, idea.challenge, idea.title,
         idea.problem, idea.solution, idea.benefits, idea.stage, f"demo-{key}",
         len(events) + int(bool(score)), created.isoformat(),
         (created + timedelta(days=last_day)).isoformat(),
         idea.author if test else None, test, review.date().isoformat() if test else None, outcome))
    if score:
        db.execute("INSERT INTO evaluations VALUES(?,?,?,?,?,?,?,?,?)",
                   (key, MANAGER, *score, (created + timedelta(days=4)).isoformat()))
    notes = {"Archived": ARCHIVE_REASONS.get(key), "Shortlisted": score[-1] if score else None,
             "Pilot": test, "Implemented": outcome}
    previous = None
    for day, stage in events:
        db.execute("""INSERT INTO status_history
            (idea_id,actor_id,from_status,to_status,private_note,created_at) VALUES(?,?,?,?,?,?)""",
            (key, MANAGER if previous else idea.author, previous, stage,
             notes.get(stage), (created + timedelta(days=day)).isoformat()))
        previous = stage
    # Vary the participants and time of day reproducibly. No self-votes.
    peers = [(key + offset) % len(AUTHORS) + 1 for offset in range(len(AUTHORS))]
    peers.remove(idea.author)
    for i, voter in enumerate(peers[:idea.votes]):
        db.execute("INSERT INTO votes VALUES(?,?,?)",
                   (key, voter, (created + timedelta(hours=2 + 2 * i)).isoformat()))
    for i, body in enumerate(idea.comments):
        db.execute("INSERT INTO comments(idea_id,author_id,body,created_at) VALUES(?,?,?,?)",
                   (key, peers[i], body, (created + timedelta(hours=5 + 6 * i)).isoformat()))


def verify(db: sqlite3.Connection) -> dict:
    """Verify the clean interview baseline. Never change records to make checks pass."""
    counts = {table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
              for table in ("ideas", "departments", "categories", "users", "challenges", "votes",
                            "comments", "evaluations", "status_history", "idea_embeddings", "ai_results")}
    counts["contributors"] = db.execute("SELECT count(DISTINCT author_id) FROM ideas").fetchone()[0]
    counts["stages"] = dict(db.execute("SELECT status,count(*) FROM ideas GROUP BY status"))
    counts["challenge_links"] = dict(db.execute(
        "SELECT challenge_id,count(*) FROM ideas WHERE challenge_id IS NOT NULL GROUP BY challenge_id"))
    expected = dict(ideas=24, departments=6, categories=len(CATEGORIES), users=13, challenges=3, contributors=12,
                    evaluations=12, votes=sum(i.votes for i in IDEAS),
                    comments=sum(len(i.comments) for i in IDEAS), status_history=63,
                    stages=dict(zip(STAGES, (6, 6, 4, 3, 3, 2))), challenge_links={1: 3, 2: 3, 3: 3},
                    ai_results=0)
    # The derived index fills asynchronously and is verified separately.
    if any(counts[key] != value for key, value in expected.items()):
        raise ValueError(f"Different from the clean fictional baseline: {counts}")
    if db.execute("PRAGMA foreign_key_check").fetchone() or db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        raise ValueError("Database integrity check failed")
    return counts
