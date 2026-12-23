from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend.app.db import connect
from backend.tests.test_foundation import server


def draft(**changes):
    return dict({
        "title": "Recheck replacement labels", "problem": "Labels change after rework.",
        "solution": "Check the new serial at the rework exit.",
        "benefits": "Keep a record of any exception.", "department_id": 1,
        "category_id": 3, "challenge_id": 1, "submission_token": "one-form",
    }, **changes)


class APITestCase(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "ideas.sqlite3"
        self.start()

    def start(self):
        self.running = server(self.path)
        self.base = self.running.__enter__()

    def tearDown(self):
        self.running.__exit__(None, None, None)

    def call(self, endpoint, role="employee", method="GET", data=None, expected=200):
        headers = {"Content-Type": "application/json"}
        if role is not None:
            headers["X-Demo-Persona"] = role
        payload = json.dumps(data).encode() if data is not None else None
        req = Request(self.base + endpoint, data=payload, method=method, headers=headers)
        try:
            response = urlopen(req, timeout=6)
        except HTTPError as exc:
            response = exc
        with response:
            body = json.load(response)
            self.assertIn(response.status, expected if isinstance(expected, tuple) else (expected,), (endpoint, body))
            return body


class ContributionTests(APITestCase):
    def test_discovery(self):
        self.assertEqual(self.call("/ideas?limit=6&page=2")["total"], 24)
        first = self.call("/ideas?limit=6")["items"]
        second = self.call("/ideas?limit=6&page=2")["items"]
        self.assertEqual(len({r["id"] for r in first + second}), 12)
        for name, field, reverse in (("newest", "created_at", True), ("oldest", "created_at", False),
                                     ("most_upvoted", "votes", True)):
            values = [r[field] for r in self.call(f"/ideas?sort={name}&limit=50")["items"]]
            self.assertEqual(values, sorted(values, reverse=reverse))
        combined = "/ideas?q=SeAls+lead&category_id=3&department_id=1&status=Under%20Review&challenge_id=1&mine=true"
        self.assertEqual([r["id"] for r in self.call(combined)["items"]], [10])
        self.assertEqual(self.call(combined, "manager")["total"], 0)
        for term in ("tamper", "duplicate", "trace", "seals"):
            self.assertIn(10, [r["id"] for r in self.call("/ideas?q=" + term)["items"]])
        self.assertEqual(self.call("/ideas?q=%25")["total"], 0)
        self.assertEqual(self.call("/ideas?mine=true")["total"], 2)
        for bad in ("sort=arbitrary", "page=0", "limit=51", "status=Draft", "author_id=1"):
            self.call("/ideas?" + bad, expected=422)
        self.call("/ideas/999", expected=404)
        self.call("/challenges/999", expected=404)

    def test_submission_both_roles_and_retry(self):
        for i, (role, author) in enumerate((("employee", "Salma Hassan"), ("manager", "Omar Nabil"))):
            saved = self.call("/ideas", role, "POST", draft(title="  Test replacement  "), 201)
            self.assertEqual((saved["title"], saved["author"], saved["status"]),
                             ("Test replacement", author, "Submitted"))
            self.assertTrue(saved["is_author"])
            self.assertEqual(saved["history"], [{"status":"Submitted", "actor":author, "created_at":saved["created_at"]}])
            self.assertEqual(self.call("/ideas?mine=true", role)["items"][0]["id"], saved["id"])
            self.assertEqual(self.call("/ideas", role, "POST", draft(title="Test replacement"))["id"], saved["id"])
            self.call("/ideas", role, "POST", draft(title="Changed title"), 409)
            self.call(f"/ideas/{saved['id']}/vote", role, "PUT", expected=403)
            preview = self.call("/preview", role)
            self.assertEqual((preview["ideas"], preview["contributors"]), (25 + i, 12 + i))
            self.assertEqual(preview["recent"][0]["id"], saved["id"])
            self.assertEqual(preview["challenges"][0]["submissions"], 4 + i)
            self.assertEqual(self.call("/challenges/1")["submissions"], 4 + i)
            self.assertEqual(self.call("/ideas?challenge_id=1")["total"], 4 + i)
            for stage, total in (("Submitted",7+i), ("Under%20Review",6), ("Shortlisted",4),
                                 ("Pilot",3), ("Implemented",3), ("Archived",2)):
                self.assertEqual(self.call("/ideas?status=" + stage)["total"], total)
        unlinked = self.call("/ideas", "manager", "POST", draft(challenge_id=None, submission_token="two"), 201)
        self.assertIsNone(unlinked["challenge"])

    def test_other_category_for_both_roles(self):
        for role in ("employee", "manager"):
            choices = self.call("/bootstrap", role)["categories"]
            self.assertEqual([c["name"] for c in choices].count("Other"), 1)
            other = next(c["id"] for c in choices if c["name"] == "Other")
            query = f"/ideas?category_id={other}"
            self.assertEqual(self.call(query + "&mine=true", role)["total"], 0)
            idea = self.call("/ideas", role, "POST", draft(category_id=other, challenge_id=None), 201)
            self.assertEqual(idea["category"], "Other")
        self.running.__exit__(None, None, None)
        self.start()
        self.assertEqual(self.call(query)["total"], 2)
        for role in ("employee", "manager"):
            found = self.call(query + "&mine=true", role)
            self.assertEqual(found["total"], 1)
            self.assertEqual(found["items"][0]["category"], "Other")

    def test_simultaneous_replays(self):
        def save(_):
            req = Request(self.base + "/ideas", data=json.dumps(draft()).encode(),
                          headers={"X-Demo-Persona":"employee", "Content-Type":"application/json"})
            with urlopen(req,timeout=6) as r:
                return r.status, json.load(r)["id"]
        with ThreadPoolExecutor(4) as pool:
            results = list(pool.map(save, range(4)))
        self.assertEqual(sorted(results), [(200,25)]*3 + [(201,25)])
        self.assertEqual(len(self.call("/ideas/25")["history"]), 1)

    def test_invalid_drafts_and_closed_challenge(self):
        for name, bad in (("title","  "),("title","X"*121),("problem","too small"),
                          ("benefits","x"*801),("solution","x"*1501),("department_id",True),
                          ("category_id",90),("department_id",99),("submission_token"," ")):
            err = self.call("/ideas", "employee", "POST", draft(**{name:bad}), 422)
            self.assertIn(name, err["field_errors"])
        self.assertEqual([r["status"] for r in self.call("/challenges")], ["Open","Open","Closed"])
        for role in ("manager","employee"):
            for link in (3, 999):
                err = self.call("/ideas", role, "POST", draft(challenge_id=link), 409)
                self.assertIn("challenge_id",err["field_errors"])
        self.assertEqual(self.call("/challenges/3")["submissions"],3)
        self.assertEqual(self.call("/preview")["ideas"],24)

    def test_actor_and_privacy(self):
        for method, route, payload in (("POST","/ideas",draft()),("POST","/ideas/1/comments",{"body":"Test"}),
                                       ("PUT","/ideas/1/vote",{})):
            for key in (None, "invalid"):
                self.call(route, key, method, payload,403)
            for field in ("user_id", "author_id", "voter_id", "role", "status"):
                self.call(route, "employee", method, dict(payload,**{field:13}),422)
        for role in ("employee", "manager"):
            for path in ("/ideas?limit=50", "/ideas/9", "/challenges/1"):
                text = json.dumps(self.call(path, role))
                for token in ("submission_token", "evaluations", "private_note", "rationale", "reviewer_id",
                              "priority", "ai_results", "pilot_test", "Trial the first scan"):
                    self.assertNotIn(token, text)
        self.call("/management/preview", expected=403)

    def test_votes_comments_restart(self):
        for role in ("employee","manager"):
            original = self.call("/ideas/1",role)
            baseline = original["votes"] - int(original["has_voted"])
            for op in ("PUT","PUT","DELETE","DELETE","PUT"):
                voted = op == "PUT"
                result = self.call("/ideas/1/vote", role, op)
                self.assertEqual(result, {"votes":baseline + int(voted),"has_voted":voted})
            for bad in (" ", "x"*1001):
                self.call("/ideas/1/comments",role,"POST",{"body":bad},422)
            self.call("/ideas/1/comments",role,"POST",{"body":"  <b>Plain text</b>  "},201)
        self.call("/ideas", "manager", "POST", draft(), 201)
        self.running.__exit__(None,None,None)
        self.start()
        self.assertEqual(self.call("/ideas/25")["author"], "Omar Nabil")
        for role in ("manager", "employee"):
            saved = self.call("/ideas/1",role)
            self.assertTrue(saved["has_voted"])
            self.assertEqual(saved["comments"][-1]["body"], "<b>Plain text</b>")
            self.assertEqual([c["author"] for c in saved["comments"][-2:]], ["Salma Hassan","Omar Nabil"])
            self.assertEqual(len(saved["comments"]), saved["comment_count"])
            summary = next(r for r in self.call("/ideas?limit=50",role)["items"] if r["id"]==1)
            self.assertEqual((summary["votes"],summary["comment_count"]),(saved["votes"],saved["comment_count"]))
        with closing(connect(self.path,readonly=True)) as db:
            self.assertFalse(db.execute("PRAGMA foreign_key_check").fetchall())

    def test_read_only(self):
        for key in (4,8):
            self.assertTrue(self.call(f"/ideas/{key}")["read_only"])
            for role in ("employee","manager"):
                for method in ("PUT","DELETE"):
                    self.call(f"/ideas/{key}/vote",role,method,expected=409)
                self.call(f"/ideas/{key}/comments",role,"POST",{"body":"Cannot add"},409)
