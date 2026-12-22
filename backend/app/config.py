"""Local-only database configuration. No provider credentials are needed."""
import os
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
STAGES = ("Submitted", "Under Review", "Shortlisted", "Pilot", "Implemented", "Archived")


def database_path() -> Path:
    name = os.getenv("HUB_DATABASE", "innovation.sqlite3")
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}\.sqlite3", name):
        raise ValueError("HUB_DATABASE must be a simple .sqlite3 filename")
    return ROOT / "data" / name
