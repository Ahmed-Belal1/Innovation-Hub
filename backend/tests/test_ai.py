"""AI contract, access, persistence and failure tests with deterministic transport."""
from contextlib import closing
import json
from unittest.mock import Mock, patch

from backend.app.db import connect
from backend.app.groq_ai import AIError, Groq
from backend.tests.retrieval_cases import INTERVIEW
from backend.tests.test_contributions import APITestCase, draft
from backend.tests.test_foundation import server

CATEGORY = "/ai/category"
ANALYSIS = "/management/ideas/9/analysis"
PORTFOLIO = "/management/portfolio-insights"
CONFIRM = {"fictional": True}


class Provider(Groq):
    def __init__(self):
        super().__init__("openai/gpt-oss-120b", enabled=False)
        self._key = "test-fixture-value"
        self.requests = []
        self.error = None
        self.override = None

    def request(self, payload):
        self.requests.append(payload)
        if self.error:
            raise self.error
        data = json.loads(payload["messages"][1]["content"])
        task = payload["response_format"]["json_schema"]["name"]
        result = {
            "category": lambda: {"category_id": 8, "reason": "The draft describes an office procedure."},
            "analysis": lambda: {
                "summary": "The proposal describes a verification step.",
                "author_benefits": [data["benefits"]],
                "inferred_risks": [{"observation": "A check may slow packing.",
                                    "check": "Observe the handoff.", "source_field": "solution"}],
                "possible_dependencies": [], "missing_information": ["How are labels printed?"],
                "evaluator_questions": ["What is the fallback procedure?"],
            },
            "portfolio": lambda: {"insights": [{
                "kind": "Recurring theme", "title": "Shared verification steps", "observation": "Proposals add checks.",
                "question": "Can teams share a test?", "idea_ids": [row["id"] for row in data["ideas"][:2]],
            }]},
        }[task]()
        return {"choices": [{"finish_reason":"stop", "message":{"content":json.dumps(self.override or result)}}]}


class AITests(APITestCase):
    def start(self):
        self.provider = Provider()
        self.running = server(self.path, groq=self.provider)
        self.base = self.running.__enter__()

    def send(self, path, payload=CONFIRM, role="manager", expected=200):
        return self.call(path, role, "POST", payload, expected)

    def test_access_scope_and_explicit_generation(self):
        for path in (ANALYSIS, PORTFOLIO):
            self.assertIsNone(self.call(path, "manager")["result"])
            for role in ("employee", "unsupported", None):
                self.call(path, role, expected=403)
                self.send(path, role=role, expected=403)
        self.assertFalse(self.provider.requests)
        for role in ("employee","manager"):
            self.assertEqual(self.send(CATEGORY, {**INTERVIEW, **CONFIRM}, role)["category_id"], 8)
        fields = json.loads(self.provider.requests[0]["messages"][1]["content"])
        self.assertEqual(set(fields), {*INTERVIEW.keys(), "categories"})
        self.assertTrue(any(row["name"] == "Other" for row in fields["categories"]))
        self.send(CATEGORY, INTERVIEW, expected=422)
        self.send(CATEGORY, {**INTERVIEW, **CONFIRM}, role=None, expected=403)
        self.send(ANALYSIS, {"fictional": False}, expected=422)
        self.send("/management/ideas/999/analysis", expected=404)
        for field in ("operator@example.invalid", "+1 (555) 111-2222", "Salma Hassan", self.provider._key):
            self.send(CATEGORY, {**INTERVIEW, **CONFIRM, "solution":field}, expected=422)
        self.assertEqual(len(self.provider.requests), 2)

    def test_analysis_cache_replay_and_public_privacy(self):
        before = self.call("/management/ideas/9", "manager")
        saved = self.send(ANALYSIS)["result"]
        request = self.provider.requests[0]
        source = json.loads(request["messages"][1]["content"])
        self.assertEqual(set(source), {*INTERVIEW.keys(), "id", "category", "challenge"})
        self.assertIn("untrusted data", request["messages"][0]["content"])
        self.assertNotIn(self.provider._key, json.dumps(request))
        self.assertEqual(self.send(ANALYSIS)["result"], saved)
        self.assertEqual(self.call(ANALYSIS, "manager")["result"], saved)
        self.assertEqual(len(self.provider.requests), 1)
        # Even existing valid cached analysis remains available when Groq fails.
        self.provider.error = AIError(429, "Rate limit reached.", 30)
        self.send(ANALYSIS, {**CONFIRM, "refresh":True}, expected=429)
        self.assertEqual(self.call(ANALYSIS, "manager")["result"], saved)
        self.assertEqual(self.call("/management/ideas/9", "manager"), before)
        for role in ("employee","manager"):
            self.assertNotIn("inferred_risks", self.call("/ideas/9", role))
        self.running.__exit__(None, None, None)
        self.start()
        self.assertEqual(self.call(ANALYSIS, "manager")["result"], saved)
        self.assertFalse(self.provider.requests)
        self.send(ANALYSIS, {**CONFIRM, "refresh":True})
        with closing(connect(self.path)) as db:
            row = db.execute("SELECT * FROM ai_results").fetchone()
            self.assertEqual(row["idea_id"], 9)
            self.assertEqual(len(row["input_hash"]), 64)
            self.assertTrue(row["prompt_version"] and row["schema_version"])
            self.assertEqual(db.execute("SELECT count(*) FROM ai_results").fetchone()[0], 1)

    def test_invalid_outputs_never_replace_valid_results(self):
        saved = self.send(ANALYSIS)
        for result in ({**saved["result"]["result"], "author_benefits":["Made up benefits"]},
                       {**saved["result"]["result"], "summary":"Savings of 100 dollars."},
                       {**saved["result"]["result"], "priority":"High"},
                       {**saved["result"]["result"], "summary":"See operator@example.invalid"}):
            self.provider.override = result
            self.send(ANALYSIS, {**CONFIRM, "refresh":True}, expected=502)
            self.assertEqual(self.call(ANALYSIS, "manager"), saved)
        self.provider.override = {"category_id": 999, "reason":"Unknown category."}
        self.send(CATEGORY, {**INTERVIEW, **CONFIRM}, expected=502)

    def test_portfolio_references_scope_and_freshness(self):
        self.provider.override = {"insights":[{
            "kind":"Recurring theme","title":"Theme","observation":"Extra check.","question":"Why?",
            "idea_ids":[9,21],  # Archived idea is outside the snapshot.
        }]}
        self.send(PORTFOLIO, expected=502)
        self.assertIsNone(self.call(PORTFOLIO, "manager")["result"])
        invalid = self.provider.override["insights"][0]
        self.provider.override = {"insights": [invalid, {**invalid, "idea_ids":[9, 10]}]}
        saved = self.send(PORTFOLIO)["result"]
        self.assertEqual(len(saved["result"]["insights"]), 1)
        self.assertEqual(saved["result"]["insights"][0]["idea_ids"], [9, 10])
        self.assertEqual((saved["analyzed"], saved["eligible"]), (22,22))
        self.assertEqual({row["id"] for row in saved["evidence"]}, set(saved["result"]["insights"][0]["idea_ids"]))
        evidence = json.loads(self.provider.requests[-1]["messages"][1]["content"])
        self.assertNotIn("Archived", json.dumps(evidence))
        self.assertEqual(set(evidence["ideas"][0]), {"id","title","problem","solution","category","department","status"})
        self.call("/ideas", "employee", "POST", draft(), 201)
        self.assertTrue(self.call(PORTFOLIO, "manager")["result"]["stale"])
        self.provider.override = None
        refreshed = self.send(PORTFOLIO)["result"]
        self.assertFalse(refreshed["stale"])
        self.assertEqual(refreshed["analyzed"], 23)

    def test_unavailable_does_not_disable_contribution_or_review(self):
        self.provider.error = AIError(503, "Groq unavailable.")
        self.send(CATEGORY, {**INTERVIEW, **CONFIRM}, "employee", 503)
        new = self.call("/ideas", "employee", "POST", draft(), 201)
        self.send(f'/management/ideas/{new["id"]}/analysis', expected=503)
        review = self.call(f'/management/ideas/{new["id"]}', "manager")
        self.call(f'/management/ideas/{new["id"]}/transitions', "manager", "POST",
                  {"expected_version":review["version"],"target":"Under Review"})
        self.call("/health")

    def test_provider_rate_limit_and_transport_errors(self):
        provider = Groq(enabled=False)
        provider._key = "test-fixture-value"
        reply = Mock(status=429)
        reply.getheader.return_value = "45"
        with patch("backend.app.groq_ai.http.client.HTTPSConnection") as connect_remote:
            connect_remote.return_value.getresponse.return_value.__enter__.return_value = reply
            for _ in range(2):
                with self.assertRaises(AIError) as error:
                    provider.request({})
                self.assertEqual(error.exception.status, 429)
                self.assertGreater(error.exception.retry_after, 0)
            self.assertEqual(connect_remote.call_count, 1)
        provider._limited_until = 0
        with patch("backend.app.groq_ai.http.client.HTTPSConnection", side_effect=TimeoutError):
            with self.assertRaises(AIError) as error:
                provider.request({})
            self.assertEqual(error.exception.status, 503)
