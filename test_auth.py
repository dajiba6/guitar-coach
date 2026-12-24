import json
import os
import threading
import unittest
from unittest.mock import patch
from urllib.request import Request, urlopen

with patch.dict(os.environ, GUITAR_DB=":memory:"):
    import app


# Synthetic malformed JSON cookie exercises tolerance without real identifiers.
G_STATE = 'synthetic_unrelated={"test":"synthetic-only","nested":{"enabled":true}}'



class AuthCookieTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.AppHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, path, cookie, method="GET", body=None):
        data = None if body is None else json.dumps(body).encode()
        headers = {"Cookie": cookie}
        if data is not None:
            headers["Content-Type"] = "application/json"
        req = Request(self.base + path, data=data, headers=headers, method=method)
        with urlopen(req) as response:
            return response.status, json.loads(response.read().decode())

    def test_session_survives_other_localhost_cookies(self):
        user = app.STORE.create_user("cookieuser", "secret1")
        token = app.STORE.create_session(user["id"])
        status, payload = self.request(
            "/api/me", f"{G_STATE}; kama_session={token}; servio_visitor_id=abc"
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["user"]["username"], "cookieuser")
        status, payload = self.request(
            "/api/songs", f"{G_STATE}; kama_session={token}"
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["userId"], user["id"])


if __name__ == "__main__":
    unittest.main()
