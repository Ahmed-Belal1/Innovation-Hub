"""Run from the project root with python -m backend.app.db init|seed|verify."""
import argparse
from contextlib import closing
from pathlib import Path
import sqlite3

from .config import ROOT, database_path
from .seed import populate, verify


def connect(path: Path, *, readonly: bool = False) -> sqlite3.Connection:
    mode = "ro" if readonly else "rwc"
    con = sqlite3.connect(f"{path.resolve().as_uri()}?mode={mode}", uri=True, timeout=4)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def initialize(path: Path, *, seed: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as con, con:
        version = con.execute("PRAGMA user_version").fetchone()[0]
        if version > 1:
            raise RuntimeError("Database is newer than this application")
        if version == 0:
            script = (ROOT / "backend/migrations/001_foundation.sql").read_text(encoding="utf-8")
            con.executescript("BEGIN IMMEDIATE;\n" + script + "\nPRAGMA user_version = 1; COMMIT;")
        if seed:
            con.execute("BEGIN IMMEDIATE")
            if not con.execute("SELECT 1 FROM demo_seed WHERE version=1").fetchone():
                populate(con)
                verify(con)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["init", "seed", "verify"])
    action = parser.parse_args().action
    path = database_path()
    if action != "verify":
        initialize(path, seed=action == "seed")
    print(path.name, action)
    if action != "init":
        with closing(connect(path, readonly=True)) as con:
            print(verify(con))
