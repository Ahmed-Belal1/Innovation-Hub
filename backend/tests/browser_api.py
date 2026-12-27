"""Serve only a new temporary database for the lifetime of the browser test pipe."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from backend.app.groq_ai import Groq
from .test_foundation import server

if __name__ == "__main__":
    with TemporaryDirectory() as directory, server(Path(directory) / "browser.sqlite3",
                                                  indexing="--live" in sys.argv,
                                                  groq=Groq(enabled="--groq" in sys.argv)) as base:
        print(base.removesuffix("/api"), flush=True)
        sys.stdin.readline()
