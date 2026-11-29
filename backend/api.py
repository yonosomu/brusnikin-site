"""Public schedule and collaboration form for the GitHub Pages site."""
import re
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import UUID

from flask import Flask, abort, jsonify, request

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024
DATABASE = Path("/var/lib/brusnikin/site.sqlite3")
FIELDS = {"name": 150, "org": 200, "email": 254, "message": 5000}


def connect():
    db = sqlite3.connect(DATABASE.as_uri() + "?mode=rw", uri=True)
    db.execute("PRAGMA foreign_keys=ON")
    return db


@app.get("/api/performances")
def performances():
    with closing(connect()) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute("""
            SELECT s.id, s.name, substr(p.starts_at,1,10) AS release_date,
                   substr(p.starts_at,12,5) AS time, p.venue AS place,
                   p.ticket_url AS url, p.premiere
            FROM performances p JOIN shows s ON s.id = p.show_id
            WHERE p.status = 'scheduled' AND julianday(p.starts_at) >= julianday('now')
            ORDER BY julianday(p.starts_at), p.id
        """)
        return jsonify([dict(row) for row in rows])


@app.post("/api/partner-requests")
def submit():
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    values = {}
    for field, limit in FIELDS.items():
        value = data.get(field, "")
        if not isinstance(value, str) or len(value) > limit:
            abort(422)
        values[field] = value.strip()
    if not values["name"] or not values["message"] or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", values["email"]):
        abort(422)
    try:
        token = str(UUID(str(data.get("token"))))
    except ValueError:
        abort(422)
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        receipt = db.execute("SELECT request_id FROM request_receipts WHERE token=?", (token,)).fetchone()
        if receipt:
            return jsonify(id=receipt[0]), 200
        cursor = db.execute("""INSERT INTO partner_requests(name,organization,email,message)
                               VALUES (:name,:org,:email,:message)""", values)
        db.execute("INSERT INTO request_receipts VALUES (?,?)", (token, cursor.lastrowid))
        return jsonify(id=cursor.lastrowid), 201


from admin import setup
setup(app, connect)
