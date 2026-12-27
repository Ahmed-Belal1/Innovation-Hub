import json
from contextlib import contextmanager
from pathlib import Path
import socket
import sqlite3
import tempfile
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import uvicorn

from backend.app.config import STAGES
from backend.app.db import connect, initialize
from backend.app.groq_ai import Groq
from backend.app.main import create_app
from backend.app.seed import verify


@contextmanager
def server(path, *, indexing=False, client=None, groq=None):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        api = uvicorn.Server(uvicorn.Config(create_app(path, indexing=indexing, client=client,
                                                       groq=groq if groq is not None else Groq(enabled=False)),
                                           log_level="error", access_log=False))
        thread = threading.Thread(target=api.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(200):
                if api.started:
                    break
                time.sleep(.025)
            if not api.started:
                raise RuntimeError("Test server could not start")
            yield f"http://127.0.0.1:{sock.getsockname()[1]}/api"
        finally:
            api.should_exit = True
            thread.join(5)


def request(base, route, persona=None, method="GET"):
    headers = {"X-Demo-Persona": persona} if persona else {}
    try:
        with urlopen(Request(base + route, headers=headers, method=method), timeout=5) as res:
            return res.status, json.load(res)
    except HTTPError as exc:
        with exc:
            return exc.code, json.load(exc)


class FoundationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.sqlite3"
        initialize(self.path)
        self.db = connect(self.path)
        self.addCleanup(self.db.close)

    def test_seed_exact_and_repeatable(self):
        before = list(self.db.iterdump())
        initialize(self.path)
        self.assertEqual(before, list(self.db.iterdump()))
        data = verify(self.db)
        self.assertEqual((data["votes"], data["comments"]), (107, 26))
        self.assertEqual(dict(self.db.execute("SELECT department_id,count(*) FROM users WHERE role='Employee' GROUP BY 1")),
                         {key: 2 for key in range(1, 7)})
        self.assertEqual(self.db.execute("SELECT count(DISTINCT category_id) FROM ideas").fetchone()[0], 7)
        self.assertEqual(self.db.execute("SELECT count(*) FROM votes v JOIN ideas i ON v.idea_id=i.id "
                                         "WHERE v.user_id=i.author_id").fetchone()[0], 0)

    def test_other_category_upgrade_preserves_existing_records(self):
        # Recreate the populated version 1 database, including a post-seed edit.
        with self.db:
            self.db.execute("DELETE FROM categories WHERE name='Other'")
            self.db.execute("UPDATE ideas SET title='Existing local proposal' WHERE id=1")
            self.db.execute("PRAGMA user_version = 1")
        before = list(self.db.iterdump())
        initialize(self.path)
        initialize(self.path)
        self.assertEqual(self.db.execute("PRAGMA user_version").fetchone()[0], 2)
        after = list(self.db.iterdump())
        after.remove('INSERT INTO "categories" VALUES(8,\'Other\');')
        self.assertEqual(after, before)
        self.assertEqual(verify(self.db)["categories"], 8)

    def test_idea_lifecycles(self):
        for idea in self.db.execute("SELECT * FROM ideas"):
            args = (idea["id"],)
            rows = self.db.execute("SELECT * FROM status_history WHERE idea_id=? ORDER BY created_at", args).fetchall()
            stages = list(STAGES[:STAGES.index(idea["status"]) + 1])
            if idea["status"] == "Archived":
                stages = ["Submitted", "Under Review", "Archived"]
            self.assertEqual([r["to_status"] for r in rows], stages)
            self.assertEqual([r["from_status"] for r in rows], [None] + stages[:-1])
            self.assertEqual(rows[0]["actor_id"], idea["author_id"])
            self.assertEqual(rows[0]["created_at"], idea["created_at"])
            self.assertTrue(all(row["actor_id"] == 13 for row in rows[1:]))
            score = self.db.execute("SELECT * FROM evaluations WHERE idea_id=?", args).fetchone()
            if score:
                self.assertGreater(score["updated_at"], rows[1]["created_at"])
                self.assertEqual(score["reviewer_id"], 13)
            if "Shortlisted" in stages:
                self.assertIsNotNone(score)
                self.assertLess(score["updated_at"], rows[2]["created_at"])
            if idea["status"] in ("Archived", "Implemented"):
                for table in ("comments", "votes"):
                    for activity in self.db.execute(f"SELECT created_at FROM {table} WHERE idea_id=?", args):
                        self.assertTrue(idea["created_at"] <= activity[0] <= rows[-1]["created_at"])

    def test_constraints(self):
        for sql in ("UPDATE evaluations SET impact=6", "UPDATE evaluations SET feasibility=2.5",
                    "UPDATE ideas SET category_id=1000", "UPDATE ideas SET status='Invalid'",
                    "UPDATE ideas SET pilot_owner_id=NULL WHERE status='Pilot'",
                    "INSERT INTO votes SELECT * FROM votes LIMIT 1",
                    "UPDATE status_history SET private_note='rewrite'",
                    "INSERT INTO idea_embeddings(idea_id,state) VALUES(1,'ready')"):
            with self.subTest(sql=sql), self.assertRaises(sqlite3.IntegrityError):
                self.db.execute(sql)
            self.db.rollback()

    def test_default_and_manager_access(self):
        with server(self.path) as base:
            self.assertEqual(request(base, "/health"), (200, {"database": "ready", "status": "ok"}))
            self.assertEqual(request(base, "/bootstrap")[1]["active"]["name"], "Salma Hassan")
            for key, name in (("employee", "Salma Hassan"), ("manager", "Omar Nabil")):
                with self.subTest(persona=key):
                    status, bootstrap = request(base, "/bootstrap", key)
                    self.assertEqual(status, 200)
                    self.assertEqual(bootstrap["active"]["name"], name)
                    self.assertEqual(bootstrap["active"]["key"], key)
                    status, preview = request(base, "/preview", key)
                    self.assertEqual(status, 200)
                    self.assertEqual(preview["ideas"], 24)
                    self.assertNotIn("evaluations", preview)
            for persona in (None, "employee", "admin"):
                self.assertEqual(request(base, "/management/preview", persona)[0], 403)
            self.assertEqual(request(base, "/bootstrap", "unknown")[0], 403)
            self.assertEqual(request(base, "/management/preview", "manager"), (200, {"evaluations": 12}))
            self.assertEqual(request(base, "/preview", method="POST")[0], 405)
            self.assertEqual(request(base, "/ideas")[0], 200)
            for route in ("/bootstrap", "/preview", "/health"):
                body = json.dumps(request(base, route)[1])
                for field in ("private_note", "rationale", "submission_token", "GROQ_API_KEY", "pilot_test"):
                    self.assertNotIn(field, body)

    def test_restart_keeps_existing_data(self):
        with server(self.path) as base:
            before = request(base, "/preview")[1]
            self.assertEqual((before["ideas"], before["contributors"]), (24, 12))
            self.assertEqual([c["submissions"] for c in before["challenges"]], [3, 3, 3])
        with self.db:
            self.db.execute("UPDATE ideas SET title='Local persistence check' WHERE id=1")
        with server(self.path) as base:
            self.assertEqual(request(base, "/preview")[1]["recent"][0]["title"], "Local persistence check")

    def test_missing_database_returns_safe_error(self):
        with server(self.path) as base:
            self.db.close()
            self.path.rename(self.path.with_suffix(".moved"))
            self.assertEqual(request(base, "/health"), (503, {"detail": "Local database unavailable"}))
            self.assertFalse(self.path.exists())
