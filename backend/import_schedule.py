"""Initialize the database and seed it once from the site's content.js."""
import argparse
import json
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo


def initialize(db_path, content_path):
    content = content_path.read_text(encoding="utf-8").strip()
    data = json.loads(content.removeprefix("const CONTENT = ").removesuffix(";"))
    moscow = ZoneInfo("Europe/Moscow")
    performances = [
        (e["id"], datetime.fromisoformat(f"{e['release_date']}T{e['time']}").replace(tzinfo=moscow).isoformat(),
         e["place"], e["url"], e["premiere"])
        for e in data["events"]
    ]
    schema = Path(__file__).with_name("001_initial.sql").read_text()
    with closing(sqlite3.connect(db_path)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version == 1:
            return
        if version != 0:
            raise ValueError(f"Unsupported schema version {version}")
        # Keep DDL and seed in one transaction; executescript may commit implicitly.
        statement = ""
        for line in schema.splitlines(keepends=True):
            statement += line
            if sqlite3.complete_statement(statement):
                db.execute(statement)
                statement = ""
        db.executemany("INSERT INTO shows(id,name) VALUES (?,?)",
                       [(key, show["name"]) for key, show in data["shows"].items()])
        db.executemany("""INSERT INTO performances(show_id,starts_at,venue,ticket_url,premiere)
                          VALUES (?,?,?,?,?)""", performances)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("content", type=Path)
    args = parser.parse_args()
    initialize(args.database, args.content)
