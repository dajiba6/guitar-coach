import os
import unittest
from datetime import datetime
from unittest.mock import patch

with patch.dict(os.environ, GUITAR_DB=":memory:"):
    import app


class PracticeTest(unittest.TestCase):
    def setUp(self):
        self.store = app.Store(app.Path(":memory:"))
        self.addCleanup(self.store.conn.close)
        self.store.conn.executemany(
            "INSERT INTO users (username, password, created) VALUES (?, '', 0)",
            [("first",), ("second",)],
        )
        self.now = datetime(2026, 12, 23, 15, tzinfo=app.PRACTICE_ZONE)
        self.midnight = int(self.now.replace(hour=0).timestamp() * 1000)

    def record(self, start, end, user=1):
        self.store.record_practice(
            user, self.midnight + start * 1000, self.midnight + end * 1000
        )

    def stats(self):
        with patch.object(app, "datetime", wraps=datetime) as clock:
            clock.now.return_value = self.now
            return self.store.practice_stats(1)

    def test_overlapping_tabs_retries_and_delayed_heartbeats(self):
        self.record(0, 15)
        self.record(30, 50)
        self.record(10, 35)
        self.record(10, 35)
        self.record(50, 60)
        self.record(90, 120)
        self.record(0, 160, user=2)
        stats = self.stats()
        self.assertEqual(stats["days"], {"2026-12-23": 90})
        self.assertEqual(stats["longest"], 60)
        self.assertEqual(stats["average"], 30)

    def test_sunday_to_monday_split_and_all_time_best(self):
        monday = -2 * 86400
        self.record(monday - 12, monday + 18)
        self.record(-100 * 86400, -100 * 86400 + 120)
        stats = self.stats()
        self.assertEqual(stats["days"], {"2026-12-20": 12, "2026-12-21": 18})
        self.assertEqual(stats["longest"], 120)
        self.assertEqual(stats["average"], 6)

    def test_weekly_ranking_clips_monday_and_shares_places(self):
        monday = -2 * 86400
        self.record(monday - 5, monday + 10)
        self.record(0, 10, user=2)
        with patch.object(app, "datetime", wraps=datetime) as clock:
            clock.now.return_value = self.now
            board = self.store.leaderboard(2)["entries"]
            self.assertEqual([r["rank"] for r in board], [1, 1])
            self.assertEqual(board[0]["seconds"], 10)
            self.record(10, 15, user=2)
            board = self.store.leaderboard(2)["entries"]
            self.assertTrue(board[0]["me"])
            self.assertEqual(board[1]["rank"], 2)

    def test_upload_code_persists_across_sessions_until_reset(self):
        first = self.store.agent_access(1, "PUT")["token"]
        self.assertEqual(first, self.store.agent_access(1, "PUT")["token"])
        self.assertNotEqual(first, self.store.agent_access(2, "PUT")["token"])
        rotated = self.store.agent_access(1, "POST")["token"]
        self.assertIsNone(self.store.agent_user(app.token_digest(first)))
        self.assertEqual(rotated, self.store.agent_access(1, "PUT")["token"])
        self.assertEqual(self.store.agent_user(app.token_digest(rotated)), 1)
