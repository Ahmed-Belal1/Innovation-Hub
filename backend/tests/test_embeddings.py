"""Deterministic failure, persistence and HTTP checks. No live provider here."""
from contextlib import closing
import json
import socket
import threading
import time
from unittest.mock import patch

from backend.app.db import connect, initialize, verify
from backend.app.embeddings import DIMENSIONS, Index, Ollama, Unavailable, document, query, unit
from backend.tests.retrieval_cases import INTERVIEW
from backend.tests.test_contributions import APITestCase, draft
from backend.tests.test_foundation import server


class Stub(Ollama):
    """Identical unit vectors make ID tie-breaking and eligibility observable."""
    def __init__(self):
        super().__init__()
        self.model = "nomic-embed-text:latest"
        self.digest = "a" * 64
        self.calls = []
        self.offline = False
        self.gate = None

    def _request(self, path, deadline, payload=None):
        if self.offline:
            raise Unavailable("offline")
        if path == "/api/tags":
            return {"models": [{"name": self.model, "digest": self.digest}]}
        self.calls.append(payload)
        if self.gate:
            self.gate.wait(5)
        return {"model": self.model, "embeddings": [[3.0] + [0] * (DIMENSIONS - 1) for _ in payload["input"]]}


class EmbeddingTests(APITestCase):
    def start(self):
        self.client = Stub()
        self.index = Index(self.path, self.client)
        initialize(self.path)
        self.index.refresh()
        self.client.calls.clear()
        self.running = server(self.path, indexing=True, client=self.client)
        self.base = self.running.__enter__()

    def wait_for(self, key, state):
        with closing(connect(self.path, readonly=True)) as db:
            for _ in range(150):
                row = db.execute("SELECT * FROM idea_embeddings WHERE idea_id=?", (key,)).fetchone()
                if row and row["state"] == state:
                    return row
                time.sleep(.02)
        self.fail(f"Expected {key} to become {state}")

    def test_reuse_normalization_and_revision(self):
        with closing(connect(self.path)) as db, db:
            self.assertEqual(verify(db)["idea_embeddings"], 24)
            db.execute("UPDATE ideas SET title='  ' || title || '  ' WHERE id=1")
            db.execute("UPDATE ideas SET updated_at=created_at WHERE id=2")
        self.assertEqual(self.index.refresh()["existing"], 24)
        self.assertFalse(self.client.calls)
        with closing(connect(self.path)) as db, db:
            db.execute("UPDATE ideas SET benefits='Substantially revised benefits.' WHERE id=1")
            db.execute("UPDATE idea_embeddings SET vector_json=? WHERE idea_id=2", (json.dumps([0]*DIMENSIONS),))
        self.assertEqual(self.call("/ideas/1/related")["state"], "unavailable")
        self.assertEqual(self.index.refresh()["generated"], 2)
        self.assertEqual(len(self.client.calls[0]["input"]), 2)
        self.client.digest = "b" * 64
        self.assertEqual(self.call("/ideas/1/related")["state"], "unavailable")
        self.assertEqual(self.index.refresh()["generated"], 24)
        self.assertEqual(self.index.refresh()["existing"], 24)

    def test_bad_responses_fail_closed(self):
        for bad in ([], [1] * 767, [0] * 768, *([0] * 767 + [v] for v in
                    (True, None, "1", float("inf"), float("nan"), 10**500))):
            with self.assertRaises(Unavailable):
                unit(bad)
        with patch.object(self.client, "_request", return_value={"models": []}):
            with self.assertRaisesRegex(Unavailable, "model_revision"):
                self.client.encode(["test"])
        with patch.object(self.client, "_check_revision"), patch.object(
                self.client, "_request", return_value={"model":self.client.model, "embeddings":[]}
        ):
            with self.assertRaisesRegex(Unavailable, "bad_response"):
                self.client.encode(["test"])
        client = Ollama()
        client.url = "https://invalid.example"
        with self.assertRaisesRegex(Unavailable, "configuration"):
            client.encode(["test"])

    def test_both_roles_public_contract_and_order(self):
        for role in ("manager", "employee"):
            result = self.call("/ideas?mode=semantic&q=power++quality&limit=2&page=2", role)
            self.assertEqual(result["effective_mode"], "semantic")
            self.assertEqual([c["id"] for c in result["items"]], [3, 4])
            self.assertEqual(self.client.calls[-1]["input"], [query("power quality")])
            self.assertFalse(self.client.calls[-1]["truncate"])
            related = self.call("/ideas/1/related", role)
            self.assertEqual([c["id"] for c in related["items"]], [2, 3, 4])
            self.assertEqual(related["coverage"], {"indexed":21, "eligible":21})
            similar = self.call("/ideas/similar", role, "POST", INTERVIEW)
            self.assertEqual(self.client.calls[-1]["input"], [document(INTERVIEW)])
            self.assertEqual(similar["coverage"]["eligible"], 22)
            self.assertEqual(len(similar["items"]), 3)
            for private in ("evaluation", "vector_json", "model_digest", "decision_notes", "submission_token"):
                self.assertNotIn(private, json.dumps([result, related, similar]))
            self.call("/ideas/similar", role, "POST", {"title":"A title alone"})
        self.assertEqual(self.call("/preview")["ideas"], 24)
        self.call("/ideas/999/related", expected=404)
        self.call("/ideas/9/related", "guest", expected=403)
        self.call("/ideas?mode=semantic&q=test", "guest", expected=403)
        for invalid in (None, "guest"):
            self.call("/ideas/similar", invalid, "POST", INTERVIEW, 403)
            self.call("/ideas/index/retry", invalid, "POST", expected=403)
        for invalid in ({}, {"title":" "}, {"title":"t"*121}, {**INTERVIEW,"author_id":1}):
            self.call("/ideas/similar", "employee", "POST", invalid, 422)

    def test_filtered_search_and_archived_exclusion(self):
        filters = "&category_id=3&department_id=1&challenge_id=1&status=Under+Review&mine=true"
        match = self.call("/ideas?mode=semantic&q=trace" + filters)
        self.assertEqual([c["id"] for c in match["items"]], [10])
        self.assertEqual(match["coverage"]["eligible"], 1)
        self.assertEqual(self.call("/ideas?mode=semantic&q=trace" + filters, "manager")["total"], 0)
        data = self.call("/ideas?mode=semantic&q=test&status=Archived")
        self.assertEqual([c["id"] for c in data["items"]], [8, 21])
        with closing(connect(self.path)) as db, db:
            db.execute("UPDATE ideas SET status='Archived' WHERE id=1")
        for items in (self.call("/ideas/2/related"), self.call("/ideas/similar", "manager", "POST", INTERVIEW)):
            self.assertNotIn(1, [c["id"] for c in items["items"]])

    def test_offline_fallback_failure_recovery_and_replay(self):
        self.client.offline = True
        result = self.call("/ideas?mode=semantic&q=seals&category_id=3&department_id=1&challenge_id=1&mine=true")
        self.assertEqual((result["effective_mode"], result["fallback"]), ("keyword", "unavailable"))
        self.assertEqual([c["id"] for c in result["items"]], [10])
        self.assertEqual(self.call("/ideas/similar", "employee", "POST", INTERVIEW)["state"], "unavailable")
        self.assertEqual(len(self.call("/ideas/9/related")["items"]), 3)
        saved = self.call("/ideas", "employee", "POST", draft(), 201)
        row = self.wait_for(saved["id"], "failed")
        self.assertIsNone(row["vector_json"])
        self.assertEqual(self.call("/ideas/9/related")["coverage"], {"eligible":22,"indexed":21})
        self.client.offline = False
        self.call("/ideas/index/retry", "manager", "POST", expected=202)
        self.wait_for(saved["id"], "ready")
        self.call("/ideas", "employee", "POST", draft(), 200)
        self.assertEqual(len(self.client.calls), 1)
        self.assertEqual(self.client.calls[0]["input"], [document(draft())])

    def test_slow_inference_does_not_hold_writes(self):
        gate = self.client.gate = threading.Event()
        try:
            saved = self.call("/ideas", "manager", "POST", draft(), 201)
            for _ in range(100):
                if self.client.calls:
                    break
                time.sleep(.01)
            self.assertTrue(self.client.calls)
            self.assertEqual(self.call(f"/ideas/{saved['id']}/related")["state"], "pending")
            self.call("/ideas/9/comments", "employee", "POST", {"body":"We can still comment."}, 201)
            self.assertEqual(self.call("/ideas?q=replacement")["effective_mode"], "keyword")
        finally:
            gate.set()
        self.wait_for(saved["id"], "ready")
        self.assertEqual(len(self.client.calls), 1)

    def test_timeout_falls_back_then_recovers(self):
        gate = self.client.gate = threading.Event()
        try:
            with patch.object(Index, "interactive_timeout", .08):
                result = self.call("/ideas?mode=semantic&q=seals")
                self.assertEqual((result["effective_mode"], result["fallback"]), ("keyword", "unavailable"))
                self.assertEqual(self.call("/ideas/similar", "manager", "POST", INTERVIEW)["state"], "unavailable")
                self.assertEqual(self.call("/ideas/9/related")["state"], "ready")
        finally:
            gate.set()
        self.assertEqual(self.call("/ideas?mode=semantic&q=seals")["effective_mode"], "semantic")
        self.assertEqual(len(self.client.calls), 2)

    def test_connection_refused_on_loopback(self):
        # Reserve a non-listening local port. Leave the user's Ollama untouched.
        with socket.socket() as unused, patch.object(self.client, "_request", Ollama._request.__get__(self.client)):
            unused.bind(("127.0.0.1", 0))
            self.client.url = "http://127.0.0.1:" + str(unused.getsockname()[1])
            result = self.call("/ideas?mode=semantic&q=cartons")
            self.assertEqual((result["effective_mode"], result["fallback"]), ("keyword", "unavailable"))
            self.assertEqual([c["id"] for c in result["items"]], [9])
            self.assertEqual(len(self.call("/ideas/9/related")["items"]), 3)
            saved = self.call("/ideas", "manager", "POST", draft(), 201)
            self.assertEqual(self.wait_for(saved["id"], "failed")["error_code"], "offline")
