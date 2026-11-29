import hashlib
import os
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, flash, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash

panel = Blueprint("panel", __name__, url_prefix="/admin")
STATUSES = {"new": "Новая", "in_progress": "В работе", "closed": "Закрыта"}
MOSCOW = ZoneInfo("Europe/Moscow")


def version(row):
    return hashlib.sha256(repr(tuple(row)).encode()).hexdigest()


def setup(app, connect):
    app.config.update(SECRET_KEY=os.environ["ADMIN_SESSION_KEY"], SESSION_COOKIE_SECURE=True,
                      SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict",
                      SESSION_COOKIE_PATH="/admin", PERMANENT_SESSION_LIFETIME=timedelta(hours=8))
    app.register_blueprint(panel)
    app.jinja_env.globals.update(version=version, statuses=STATUSES)
    app.extensions["admin_connect"] = connect


def database():
    from flask import current_app
    db = current_app.extensions["admin_connect"]()
    db.row_factory = sqlite3.Row
    return db


@panel.before_request
def protect():
    if request.endpoint != "panel.login" and not session.get("editor"):
        return redirect(url_for("panel.login"), code=303)
    if request.method == "POST":
        token = session.get("csrf", "")
        if not token or not secrets.compare_digest(token.encode(), request.form.get("csrf", "").encode()):
            abort(403)
    session.setdefault("csrf", secrets.token_urlsafe(32))


@panel.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "GET":
        return render_template("admin.html", view="login")
    valid = check_password_hash(os.environ["ADMIN_PASSWORD_HASH"], request.form.get("password", ""))
    if not valid or request.form.get("username") != "editor":
        return render_template("admin.html", view="login", error="Проверьте логин и пароль."), 401
    session.clear()
    session.update(editor=True, csrf=secrets.token_urlsafe(32))
    session.permanent = True
    return redirect(url_for("panel.requests"), code=303)


@panel.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("panel.login"), code=303)


@panel.get("/")
def requests():
    with closing(database()) as db:
        rows = db.execute("SELECT * FROM partner_requests ORDER BY id DESC").fetchall()
    return render_template("admin.html", view="requests", rows=rows)


def existing(db, table, item):
    row = db.execute(f"SELECT * FROM {table} WHERE id=?", (item,)).fetchone()
    if row is None:
        abort(404)
    if request.method == "POST" and request.form.get("version") != version(row):
        abort(409, "Запись изменилась. Обновите страницу и повторите действие.")
    return row


@panel.post("/requests/<int:item>")
def change_status(item):
    status = request.form.get("status")
    if status not in STATUSES:
        abort(400)
    with closing(database()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        existing(db, "partner_requests", item)
        db.execute("UPDATE partner_requests SET status=? WHERE id=?", (status, item))
    flash("Статус заявки сохранён.")
    return redirect(url_for("panel.requests"), code=303)


@panel.get("/schedule")
def schedule():
    with closing(database()) as db:
        rows = db.execute("""SELECT p.*, s.name FROM performances p JOIN shows s ON s.id=p.show_id
                             ORDER BY p.starts_at, p.id""").fetchall()
    return render_template("admin.html", view="schedule", rows=rows)


@panel.route("/schedule/new", methods=["GET", "POST"])
@panel.route("/schedule/<int:item>", methods=["GET", "POST"])
def edit(item=None):
    with closing(database()) as db, db:
        if request.method == "POST":
            db.execute("BEGIN IMMEDIATE")
        row = existing(db, "performances", item) if item is not None else {}
        shows = db.execute("SELECT id,name FROM shows ORDER BY name").fetchall()
        if request.method == "GET":
            return render_template("admin.html", view="edit", row=row, values=row, shows=shows)
        if row and row["status"] == "cancelled":
            abort(409, "Этот показ уже отменён.")
        try:
            save_show(db, item, shows)
        except (ValueError, sqlite3.IntegrityError) as exc:
            error = str(exc) if isinstance(exc, ValueError) else "Такой показ уже есть в афише."
            return render_template("admin.html", view="edit", row=row, values=request.form,
                                   shows=shows, error=error), 422
    flash("Показ сохранён.")
    return redirect(url_for("panel.schedule"), code=303)


def save_show(db, item, shows):
    form = request.form
    if form.get("show_id") not in {s["id"] for s in shows}:
        raise ValueError("Выберите спектакль.")
    try:
        start = datetime.strptime(form.get("starts_at", ""), "%Y-%m-%dT%H:%M").replace(tzinfo=MOSCOW)
    except ValueError:
        raise ValueError("Укажите дату и время показа.") from None
    venue = form.get("venue", "").strip()
    url = form.get("ticket_url", "").strip()
    if not venue or len(venue) > 500:
        raise ValueError("Укажите площадку длиной до 500 символов.")
    if url and (len(url) > 2048 or urlsplit(url).scheme != "https" or not urlsplit(url).hostname):
        raise ValueError("Укажите полную HTTPS-ссылку на билеты.")
    values = (form["show_id"], start.isoformat(), venue, url or None, int(form.get("premiere") == "1"))
    if item is None:
        db.execute("INSERT INTO performances(show_id,starts_at,venue,ticket_url,premiere) VALUES(?,?,?,?,?)", values)
    else:
        db.execute("UPDATE performances SET show_id=?,starts_at=?,venue=?,ticket_url=?,premiere=? WHERE id=?", (*values, item))


@panel.post("/schedule/<int:item>/cancel")
def cancel(item):
    with closing(database()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        existing(db, "performances", item)
        db.execute("UPDATE performances SET status='cancelled' WHERE id=?", (item,))
    flash("Показ отменён и снят с публичной афиши.")
    return redirect(url_for("panel.schedule"), code=303)
