"""Every name, address and report here is made up."""
import gzip
import io
import os
import tempfile
import unittest
import urllib.error
from datetime import datetime
from pathlib import Path

import fetch_traffy as f

PARAMS = {"name": "Test Person", "org": "Test", "purpose": "a & b", "email": "test@example.com"}
FILE = b"ticket_id,type\nMADE-UP-1,x\n"


class Reply(io.BytesIO):
    def __init__(self, body, length=None):
        super().__init__(body)
        self.headers = {"Content-Length": str(len(body) if length is None else length)}


class Fetch(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def get(self, *replies):
        self.asked = []
        replies = list(replies)

        def opener(request, timeout):
            self.asked.append(request.full_url)
            reply = replies.pop(0)
            if isinstance(reply, Exception):
                raise reply
            return reply
        return f.download("2022-06", PARAMS, self.folder, opener, wait=0)

    def test_a_folder_inside_the_repo_is_refused(self):
        for folder in (f.ROOT, f.ROOT / "data/cache", f.ROOT / "scripts/../data"):
            with self.assertRaises(SystemExit):
                f.outside_repo(folder)
        self.assertEqual(f.outside_repo(self.folder), self.folder.resolve())

    def test_months_skip_the_one_without_a_file(self):
        self.assertEqual(list(f.months("2022-02")), ["2021-09", "2021-10", "2021-12", "2022-01", "2022-02"])

    def test_params_must_be_complete(self):
        path = self.folder / "params.txt"
        path.write_text("name=Test Person\norg=Test\npurpose=x=y\n")
        with self.assertRaises(SystemExit):
            f.read_params(path)
        path.write_text(path.read_text() + "email=test@example.com\n")
        self.assertEqual(f.read_params(path)["purpose"], "x=y")

    def test_saves_after_a_retry_and_skips_the_next_time(self):
        self.assertTrue(self.get(OSError("down"), Reply(FILE, 999), Reply(FILE)))  # down, cut short, fine
        self.assertEqual(gzip.decompress((self.folder / "bangkok_2022-06.csv.gz").read_bytes()), FILE)
        self.assertIn("file_name=bangkok_2022-06", self.asked[0])
        self.assertIn("purpose=a+%26+b", self.asked[0])
        self.assertFalse(self.get())
        self.assertEqual(self.asked, [])

    def test_a_month_saved_too_early_is_fetched_again(self):
        path = self.folder / "bangkok_2022-06.csv.gz"
        old = gzip.compress(b"ticket_id,type\n")
        for saved, again in ((datetime(2022, 6, 20), True), (datetime(2022, 7, 14, 12), True), (datetime(2022, 7, 15, 12), False)):
            path.write_bytes(old)
            os.utime(path, (saved.timestamp(),) * 2)
            self.assertEqual(self.get(Reply(FILE)), again, saved)
            self.assertEqual(gzip.decompress(path.read_bytes()) == FILE, again)
        os.utime(path, (datetime(2022, 6, 20).timestamp(),) * 2)
        with self.assertRaises(SystemExit):
            self.get(*[OSError("down")] * f.TRIES)
        self.assertEqual(path.read_bytes(), old)  # the old file survives a failed download

    def test_failure_leaves_no_file_and_shows_no_personal_details(self):
        error = urllib.error.HTTPError("https://example.com/?email=test@example.com", 500, "bad", {}, None)
        with self.assertRaises(SystemExit) as caught:
            self.get(Reply(b"<html>an error page, not reports"), error, error)
        self.assertNotIn("example.com", str(caught.exception))
        self.assertEqual(list(self.folder.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
