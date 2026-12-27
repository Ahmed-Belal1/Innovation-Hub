"""Opt-in comparison using the exact Phase 6 prompts and fictional inputs."""
from contextlib import closing
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

from backend.app.ai_routes import analysis_input, category_input, portfolio_input
from backend.app.db import connect, initialize
from backend.app.groq_ai import AIError, Groq
from backend.tests.retrieval_cases import INTERVIEW


def run():
    with TemporaryDirectory() as folder:
        path = Path(folder) / "comparison.sqlite3"
        initialize(path)
        with closing(connect(path)) as db, db:
            db.execute("""INSERT INTO ideas (title,problem,solution,benefits,department_id,category_id,
                          author_id,status,created_at,updated_at,challenge_id,submission_token)
                          VALUES (:title,:problem,:solution,:benefits,1,3,1,'Submitted',
                                  '2026-12-23T15:00:00Z','2026-12-23T15:00:00Z',1,'model-comparison')""", INTERVIEW)
            idea_id = db.execute("SELECT max(id) FROM ideas").fetchone()[0]
            tasks = [
                ("category", category_input(db, INTERVIEW)),
                ("category", category_input(db, {
                    "title": "Make staff reference binders easier to find",
                    "problem": "New staff cannot locate the binder with office room maps.",
                    "solution": "Move the shared binder to the entrance and mark the spine with a descriptive label.",
                    "benefits": "Make it easier to find meeting rooms.",
                })),
                ("analysis", analysis_input(db, idea_id)),
                ("portfolio", portfolio_input(db)[0]),
            ]
    failed = 0
    for model in ("openai/gpt-oss-20b", "openai/gpt-oss-120b"):
        provider = Groq(model)
        for number, (task, source) in enumerate(tasks, start=1):
            if "--review-only" in sys.argv and task == "category":
                continue
            start = perf_counter()
            try:
                value = provider.generate(task, source).model_dump()
                print(json.dumps({"model":model,"case":number,"task":task,
                                  "seconds":round(perf_counter()-start,3),"output":value}), flush=True)
            except AIError as error:
                failed += 1
                print(json.dumps({"model":model,"case":number,"task":task,"status":error.status,
                                  "seconds":round(perf_counter()-start,3),"error":str(error)}), flush=True)
                if error.status == 503 and task == "category":
                    break
    return failed


if __name__ == "__main__":
    raise SystemExit(int(bool(run())))
