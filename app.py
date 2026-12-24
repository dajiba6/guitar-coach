"""Serve the Kama Guitar API and the rebuilt static practice room."""
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from agent_mcp import handle_mcp, token_digest

ROOT = Path(__file__).resolve().parent / "frontend" / "dist"
DATA = Path(__file__).resolve().parent / "local_data"
DB_PATH = Path(os.environ.get("GUITAR_DB", DATA / "kama.sqlite3"))
COOKIE = "kama_session"
SESSION_TTL = 30 * 24 * 3600
USERNAME = re.compile(r"^[\w\u4e00-\u9fff]{2,24}$")
SONG_ID = re.compile(r"^[A-Za-z0-9._-]{1,80}$")
MAX_BODY = 400_000
MAX_SONGS = 200
PBKDF2_ROUNDS = 200_000
PRACTICE_ZONE = timezone(timedelta(hours=8))


def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
    return salt.hex() + ":" + digest.hex()


def check_password(password, stored):
    try:
        salt_hex, digest_hex = stored.split(":", 1)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
    return hmac.compare_digest(actual, expected)


class Store:
    def __init__(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.conn.execute("PRAGMA journal_mode = WAL")
        self.lock = threading.Lock()
        with self.lock:
            self.conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
                    password TEXT NOT NULL,
                    selected TEXT NOT NULL DEFAULT 'demo',
                    created REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    expires REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS agent_grants (
                    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    digest TEXT NOT NULL UNIQUE,
                    expires REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS songs (
                    id TEXT NOT NULL,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    source TEXT NOT NULL,
                    created REAL NOT NULL,
                    PRIMARY KEY (user_id, id)
                );
                CREATE TABLE IF NOT EXISTS practice (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    start_ms INTEGER NOT NULL,
                    end_ms INTEGER NOT NULL,
                    PRIMARY KEY (user_id, start_ms)
                );
                """
            )
            if "nonce" not in {r["name"] for r in self.conn.execute("PRAGMA table_info(agent_grants)")}:
                self.conn.execute("ALTER TABLE agent_grants ADD COLUMN nonce TEXT")
            self.conn.commit()

    def user_by_name(self, username):
        with self.lock:
            return self.conn.execute(
                "SELECT * FROM users WHERE username = ? COLLATE NOCASE", (username,)
            ).fetchone()

    def user_by_id(self, user_id):
        with self.lock:
            return self.conn.execute(
                "SELECT * FROM users WHERE id = ?", (user_id,)
            ).fetchone()

    def create_user(self, username, password):
        with self.lock:
            try:
                cur = self.conn.execute(
                    "INSERT INTO users (username, password, created) VALUES (?, ?, ?)",
                    (username, hash_password(password), time.time()),
                )
                self.conn.commit()
            except sqlite3.IntegrityError:
                self.conn.rollback()
                return None
            return self.user_by_id_unlocked(cur.lastrowid)

    def user_by_id_unlocked(self, user_id):
        return self.conn.execute(
            "SELECT * FROM users WHERE id = ?", (user_id,)
        ).fetchone()

    def create_session(self, user_id):
        token = secrets.token_urlsafe(32)
        with self.lock:
            self.conn.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
            self.conn.execute(
                "INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)",
                (token, user_id, time.time() + SESSION_TTL),
            )
            self.conn.commit()
        return token

    def user_by_token(self, token):
        if not token:
            return None
        with self.lock:
            row = self.conn.execute(
                """
                SELECT users.* FROM sessions
                JOIN users ON users.id = sessions.user_id
                WHERE sessions.token = ? AND sessions.expires > ?
                """,
                (token, time.time()),
            ).fetchone()
            return row

    def drop_session(self, token):
        if not token:
            return
        with self.lock:
            self.conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            self.conn.commit()

    def agent_access(self, user_id, method):
        with self.lock, self.conn:
            if method == "DELETE":
                self.conn.execute("DELETE FROM agent_grants WHERE user_id = ?", (user_id,))
                return {"expires": None}
            if method in ("PUT", "POST"):
                # PUT reopens a grant. POST rotates it. Legacy digest-only grants
                # cannot be recovered, so upgrade them on first open.
                row = self.conn.execute(
                    """SELECT password, nonce FROM users
                       LEFT JOIN agent_grants ON users.id = user_id AND expires > ?
                       WHERE users.id = ?""", (time.time(), user_id)
                ).fetchone()
                nonce = (row["nonce"] if method == "PUT" else None) or secrets.token_hex(32)
                token = "kama_" + hmac.new(
                    row["password"].encode(), ("agent:" + nonce).encode(), "sha256"
                ).hexdigest()
                if nonce != row["nonce"]:
                    self.conn.execute(
                        """INSERT OR REPLACE INTO agent_grants (user_id, digest, expires, nonce)
                           VALUES (?, ?, ?, ?)""",
                        (user_id, token_digest(token), float("inf"), nonce),
                    )
                return {"token": token, "expires": None}
            row = self.conn.execute(
                "SELECT expires FROM agent_grants WHERE user_id = ? AND expires > ?",
                (user_id, time.time()),
            ).fetchone()
            return {"expires": row["expires"] if row and row["expires"] != float("inf") else None, "active": bool(row)}

    def agent_user(self, digest):
        with self.lock:
            row = self.conn.execute(
                "SELECT user_id FROM agent_grants WHERE digest = ? AND expires > ?",
                (digest, time.time()),
            ).fetchone()
            return row["user_id"] if row else None

    def record_practice(self, user_id, start, end):
        # Merge adjacent heartbeats and overlapping tabs, including late retries.
        with self.lock, self.conn:
            args = (user_id, end, start)
            overlap = "user_id = ? AND start_ms <= ? AND end_ms >= ?"
            first, last = self.conn.execute(
                "SELECT MIN(start_ms), MAX(end_ms) FROM practice WHERE " + overlap,
                args,
            ).fetchone()
            if first is not None:
                self.conn.execute("DELETE FROM practice WHERE " + overlap, args)
                start, end = min(start, first), max(end, last)
            self.conn.execute(
                "INSERT INTO practice (user_id, start_ms, end_ms) VALUES (?, ?, ?)",
                (user_id, start, end),
            )

    def leaderboard(self, user_id):
        now = datetime.now(PRACTICE_ZONE)
        monday = (now - timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        bounds = {"start": int(monday.timestamp()*1000), "end": int(now.timestamp()*1000)}
        with self.lock:
            rows = self.conn.execute(
                """SELECT username, user_id,
                          SUM(MIN(end_ms, :end) - MAX(start_ms, :start)) / 1000 AS seconds
                   FROM practice JOIN users ON users.id = practice.user_id
                   WHERE end_ms > :start AND start_ms < :end
                   GROUP BY user_id HAVING seconds > 0 ORDER BY seconds DESC, username""",
                bounds,
            ).fetchall()
        entries = []
        for i, row in enumerate(rows):
            if not i or row["seconds"] != rows[i-1]["seconds"]:
                rank = i + 1
            if i < 50 or row["user_id"] == user_id:
                entries.append({"rank": rank, "name": row["username"], "seconds": row["seconds"],
                                "me": row["user_id"] == user_id})
        return {"userId": user_id, "entries": entries}

    def practice_stats(self, user_id):
        now = datetime.now(PRACTICE_ZONE)
        monday = now.date() - timedelta(days=now.weekday())
        earliest = monday - timedelta(weeks=12)
        cutoff = int(datetime.combine(earliest, datetime.min.time(), PRACTICE_ZONE).timestamp() * 1000)
        with self.lock:
            longest = self.conn.execute(
                "SELECT MAX(end_ms - start_ms) FROM practice WHERE user_id = ?", (user_id,)
            ).fetchone()[0] or 0
            rows = self.conn.execute(
                "SELECT start_ms, end_ms FROM practice WHERE user_id = ? AND end_ms > ?",
                (user_id, cutoff),
            ).fetchall()
        days = {}
        for start, end in rows:
            start = max(start, cutoff)
            while start < end:
                local = datetime.fromtimestamp(start / 1000, PRACTICE_ZONE)
                midnight = local.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
                stop = min(end, int(midnight.timestamp() * 1000))
                key = local.date().isoformat()
                days[key] = days.get(key, 0) + stop - start
                start = stop
        week = sum(ms for day, ms in days.items() if monday.isoformat() <= day <= now.date().isoformat())
        return {
            "userId": user_id,
            "today": now.date().isoformat(),
            "days": {day: ms // 1000 for day, ms in days.items()},
            "longest": longest // 1000,
            "average": week // (now.weekday() + 1) // 1000,
        }

    def songs(self, user_id):
        with self.lock:
            rows = self.conn.execute(
                "SELECT id, title, source FROM songs WHERE user_id = ? ORDER BY created, id",
                (user_id,),
            ).fetchall()
            selected = self.conn.execute(
                "SELECT selected FROM users WHERE id = ?", (user_id,)
            ).fetchone()["selected"]
        songs = [dict(row) for row in rows]
        ids = {song["id"] for song in songs}
        if selected != "demo" and selected not in ids:
            selected = "demo"
        return songs, selected

    def save_song(self, user_id, song_id, title, source, *, grant=None):
        with self.lock:
            if grant:
                # A grant may have been revoked while the score was being parsed.
                if not self.conn.execute(
                    "SELECT 1 FROM agent_grants WHERE user_id = ? AND digest = ? AND expires > ?",
                    (user_id, grant, time.time()),
                ).fetchone():
                    raise ValueError("授权已失效，请重新连接。")
                existing = self.conn.execute(
                    "SELECT id, title, source FROM songs WHERE user_id = ? AND source = ?",
                    (user_id, source),
                ).fetchone()
            else:
                existing = self.conn.execute(
                    "SELECT id, title, source FROM songs WHERE user_id = ? AND id = ?",
                    (user_id, song_id),
                ).fetchone()
            if existing:
                return dict(existing), False
            count = self.conn.execute(
                "SELECT COUNT(*) AS n FROM songs WHERE user_id = ?", (user_id,)
            ).fetchone()["n"]
            if count >= MAX_SONGS:
                return None, False
            self.conn.execute(
                "INSERT INTO songs (id, user_id, title, source, created) VALUES (?, ?, ?, ?, ?)",
                (song_id, user_id, title, source, time.time()),
            )
            if not grant:
                self.conn.execute(
                    "UPDATE users SET selected = ? WHERE id = ?", (song_id, user_id)
                )
            self.conn.commit()
            return {"id": song_id, "title": title, "source": source}, True

    def delete_song(self, user_id, song_id):
        with self.lock:
            cur = self.conn.execute(
                "DELETE FROM songs WHERE user_id = ? AND id = ?", (user_id, song_id)
            )
            self.conn.execute(
                "UPDATE users SET selected = 'demo' WHERE id = ? AND selected = ?",
                (user_id, song_id),
            )
            self.conn.commit()
            return cur.rowcount > 0

    def select_song(self, user_id, song_id):
        with self.lock:
            if song_id != "demo":
                found = self.conn.execute(
                    "SELECT 1 FROM songs WHERE user_id = ? AND id = ?",
                    (user_id, song_id),
                ).fetchone()
                if not found:
                    return False
            self.conn.execute(
                "UPDATE users SET selected = ? WHERE id = ?", (song_id, user_id)
            )
            self.conn.commit()
            return True


STORE = Store(DB_PATH)


def public_user(row):
    return {"id": row["id"], "username": row["username"]}


class AppHandler(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html") or path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?", 1)[0].startswith("/api/"):
            self.handle_api()
            return
        if not (ROOT / "index.html").is_file():
            self.send_error(404, "Frontend build missing")
            return
        super().do_GET()

    def do_HEAD(self):
        if self.path.split("?", 1)[0].startswith("/api/"):
            self.handle_api()
            return
        if not (ROOT / "index.html").is_file():
            self.send_error(404, "Frontend build missing")
            return
        super().do_HEAD()

    def do_POST(self):
        self.handle_api()

    def do_PUT(self):
        self.handle_api()

    def do_DELETE(self):
        self.handle_api()

    def cookie_token(self):
        # Read only our session cookie. SimpleCookie drops the whole header when
        # another localhost cookie, such as Google's g_state, stores raw JSON.
        raw = self.headers.get("Cookie", "")
        for part in raw.split(";"):
            name, sep, value = part.strip().partition("=")
            if sep and name == COOKIE:
                return value.strip().strip('"')
        return ""

    def current_user(self):
        return STORE.user_by_token(self.cookie_token())

    def read_json(self, limit=MAX_BODY):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > limit:
            raise ValueError("请求内容无效")
        raw = self.rfile.read(length)
        data = json.loads(raw.decode())
        if not isinstance(data, dict):
            raise ValueError("请求内容无效")
        return data

    def send_json(self, status, payload, cookie=None, clear=False, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        if cookie:
            self.send_header(
                "Set-Cookie",
                f"{COOKIE}={cookie}; HttpOnly; Path=/; SameSite=Lax; Max-Age={SESSION_TTL}",
            )
        if clear:
            self.send_header(
                "Set-Cookie",
                f"{COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0",
            )
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def fail(self, status, message):
        self.send_json(status, {"error": message})

    def handle_api(self):
        path = unquote(self.path.split("?", 1)[0])
        try:
            if path in ("/api/mcp", "/api/agent"):
                origin = self.headers.get("Origin")
                host = self.headers.get("Host")
                if origin is not None and origin not in (f"http://{host}", f"https://{host}"):
                    self.fail(403, "来源不受信任")
                    return
                if path == "/api/mcp":
                    handle_mcp(self, STORE)
                    return
                if self.command in ("GET", "POST", "PUT", "DELETE"):
                    user = self.require_user()
                    if not user:
                        return
                    if self.headers.get("X-Kama-Account") != str(user["id"]):
                        self.fail(403, "请刷新页面确认当前账号")
                        return
                    self.send_json(200, STORE.agent_access(user["id"], self.command), headers={"Cache-Control": "no-store"})
                    return
            if path == "/api/health" and self.command in ("GET", "HEAD"):
                self.send_json(200, {"ok": True})
                return
            if path == "/api/me" and self.command in ("GET", "HEAD"):
                user = self.current_user()
                self.send_json(200, {"user": public_user(user) if user else None})
                return
            if path == "/api/register" and self.command == "POST":
                self.register()
                return
            if path == "/api/login" and self.command == "POST":
                self.login()
                return
            if path == "/api/logout" and self.command == "POST":
                STORE.drop_session(self.cookie_token())
                self.send_json(200, {"user": None}, clear=True)
                return
            if path == "/api/leaderboard" and self.command == "GET":
                user = self.require_user()
                if user:
                    self.send_json(200, STORE.leaderboard(user["id"]))
                return
            if path == "/api/practice" and self.command in ("GET", "POST"):
                self.practice()
                return
            if path == "/api/songs" and self.command in ("GET", "HEAD"):
                self.list_songs()
                return
            if path == "/api/songs" and self.command == "POST":
                self.create_song()
                return
            if path == "/api/songs/selected" and self.command == "PUT":
                self.select_song()
                return
            if path.startswith("/api/songs/") and self.command == "DELETE":
                self.remove_song(path.rsplit("/", 1)[-1])
                return
            self.fail(404, "接口不存在")
        except ValueError as error:
            self.fail(400, str(error) or "请求内容无效")
        except json.JSONDecodeError:
            self.fail(400, "请求内容无效")
        except Exception:
            self.fail(500, "服务器出错")

    def credentials(self):
        data = self.read_json()
        username = str(data.get("username") or "").strip()
        password = str(data.get("password") or "")
        if not USERNAME.fullmatch(username):
            raise ValueError("用户名需为 2–24 位字母、数字、下划线或汉字")
        if not 6 <= len(password) <= 72:
            raise ValueError("密码长度需为 6–72 位")
        return username, password

    def register(self):
        username, password = self.credentials()
        user = STORE.create_user(username, password)
        if not user:
            self.fail(409, "这个用户名已被使用")
            return
        token = STORE.create_session(user["id"])
        self.send_json(200, {"user": public_user(user)}, cookie=token)

    def login(self):
        username, password = self.credentials()
        user = STORE.user_by_name(username)
        if not user or not check_password(password, user["password"]):
            self.fail(401, "用户名或密码不正确")
            return
        token = STORE.create_session(user["id"])
        self.send_json(200, {"user": public_user(user)}, cookie=token)

    def require_user(self):
        user = self.current_user()
        if not user:
            self.fail(401, "请先登录")
            return None
        return user

    def practice(self):
        user = self.require_user()
        if not user:
            return
        if self.command == "GET":
            self.send_json(200, STORE.practice_stats(user["id"]))
            return
        data = self.read_json()
        if data.get("userId") != user["id"]:
            self.fail(409, "账号已切换，请刷新页面")
            return
        start, end = data.get("start"), data.get("end")
        now = time.time_ns() // 1_000_000
        if (type(start) is not int or type(end) is not int
                or not 0 < end - start <= 60_000
                or not now - 300_000 <= end <= now + 30_000):
            raise ValueError("练习时间无效")
        STORE.record_practice(user["id"], start, end)
        self.send_json(200, {"ok": True})

    def list_songs(self):
        user = self.require_user()
        if not user:
            return
        songs, selected = STORE.songs(user["id"])
        self.send_json(200, {"userId": user["id"], "songs": songs, "selected": selected})

    def create_song(self):
        user = self.require_user()
        if not user:
            return
        data = self.read_json()
        title = str(data.get("title") or "").strip()
        source = str(data.get("source") or "")
        song_id = str(data.get("id") or secrets.token_hex(8))
        if not title or len(title) > 200:
            raise ValueError("曲目标题无效")
        if not source.strip() or len(source) > 300_000:
            raise ValueError("乐谱内容无效")
        if not SONG_ID.fullmatch(song_id):
            raise ValueError("曲目编号无效")
        song, created = STORE.save_song(user["id"], song_id, title, source)
        if song is None:
            self.fail(400, "曲库已满，请先删除一些曲目")
            return
        self.send_json(200 if not created else 201, {"song": song})

    def select_song(self):
        user = self.require_user()
        if not user:
            return
        data = self.read_json()
        song_id = str(data.get("id") or "")
        if song_id != "demo" and not SONG_ID.fullmatch(song_id):
            raise ValueError("曲目编号无效")
        if not STORE.select_song(user["id"], song_id):
            self.fail(404, "曲目不存在")
            return
        self.send_json(200, {"selected": song_id})

    def remove_song(self, song_id):
        user = self.require_user()
        if not user:
            return
        if not SONG_ID.fullmatch(song_id) or song_id == "demo":
            self.fail(400, "曲目编号无效")
            return
        if not STORE.delete_song(user["id"], song_id):
            self.fail(404, "曲目不存在")
            return
        self.send_json(200, {"ok": True})


if __name__ == "__main__":
    address = (
        os.environ.get("GUITAR_HOST", "127.0.0.1"),
        int(os.environ.get("GUITAR_PORT", "8095")),
    )
    handler = partial(AppHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(address, handler)
    mode = "static+api" if (ROOT / "index.html").is_file() else "api"
    print(f"Kama Guitar http://{address[0]}:{address[1]} ({mode})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
