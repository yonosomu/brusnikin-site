"""Upload a verified SQLite snapshot to the project's private B2 bucket."""
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from b2sdk.v3 import B2Api, InMemoryAccountInfo


def snapshot(source, destination):
    uri = source.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as live, closing(sqlite3.connect(destination)) as copy:
        live.backup(copy, pages=128, sleep=0.05)
        if copy.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("Snapshot failed integrity check")
        if copy.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Snapshot contains broken references")
        for table in ("partner_requests", "shows", "performances"):
            copy.execute(f"SELECT 1 FROM {table} LIMIT 0")


def main():
    api = B2Api(InMemoryAccountInfo())
    api.authorize_account(os.environ["B2_APPLICATION_KEY_ID"], os.environ["B2_APPLICATION_KEY"])
    bucket = api.get_bucket_by_id(os.environ["B2_BUCKET_ID"])
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    with TemporaryDirectory(prefix="brusnikin-backup-") as directory:
        path = Path(directory) / "site.sqlite3"
        snapshot(Path("/var/lib/brusnikin/site.sqlite3"), path)
        uploaded = bucket.upload_local_file(local_file=str(path), file_name=f"sqlite/{stamp}.sqlite3")
        print(f"Uploaded {uploaded.file_name} ({uploaded.size} bytes)", flush=True)


if __name__ == "__main__":
    main()
