#!/usr/bin/env python3
"""Validate the D1 schema migrations against SQLite before publishing."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = [ROOT / "migrations/0001_core.sql", ROOT / "migrations/0002_imported_archive.sql", ROOT / "migrations/0003_owner_publications.sql"]

def main():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys = ON")
    for migration in MIGRATIONS:
        if not migration.is_file():
            raise SystemExit(f"Missing migration: {migration.relative_to(ROOT)}")
        try:
            db.executescript(migration.read_text(encoding="utf-8"))
        except sqlite3.Error as exc:
            raise SystemExit(f"Migration failed: {migration.name}: {exc}") from exc
        print(f"PASS {migration.relative_to(ROOT)}")
    tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    required = {"accounts", "books", "articles", "imported_articles", "site_publications"}
    missing = required - tables
    if missing:
        raise SystemExit("Missing expected tables: " + ", ".join(sorted(missing)))
    columns = {row[1] for row in db.execute("PRAGMA table_info(site_publications)")}
    for column in ("id", "content_type", "title", "body", "publication_status", "published_at"):
        if column not in columns:
            raise SystemExit(f"site_publications is missing column: {column}")
    print("PASS schema tables and publication columns")
    db.close()

if __name__ == "__main__":
    main()
