"""Exercise the audit's rejection paths without changing the bank."""

import argparse
import copy
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from audit import audit

root = Path("work/content")


class ReadingIntegrity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.parts = json.loads((root / "C18-T1" / "reading.json").read_text(encoding="utf-8"))

    def setUp(self):
        self.data = copy.deepcopy(self.parts)

    def rejected(self, message):
        with TemporaryDirectory() as temp:
            path = Path(temp) / "C18-T1" / "reading.json"
            path.parent.mkdir()
            path.write_text(json.dumps(self.data), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, message):
                audit(Path(temp))

    def test_passage_count(self):
        self.data.pop()
        self.rejected("expected three passages")

    def test_wrong_key(self):
        first = self.data[0]["groups"][0]["questions"]
        first[0]["answers"], first[1]["answers"] = first[1]["answers"], first[0]["answers"]
        self.rejected("answer differs from checked key")

    def test_invalid_key_page(self):
        self.data[0]["groups"][0]["questions"][0]["keyPage"] += 1
        self.rejected("source references")

    def test_duplicate_field(self):
        self.data[0]["groups"][0]["blocks"].append("{{1}}")
        self.rejected("duplicate or missing field")

    def test_word_limit(self):
        self.data[0]["groups"][0]["maxWords"] = 1
        self.rejected("word rule")

    def test_missing_choice(self):
        self.data[1]["groups"][0]["options"].pop()
        self.rejected("passage section labels")

    def test_passage_drift(self):
        self.data[0]["title"] += "."
        self.rejected("content differs from reviewed passages")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=root)
    root = parser.parse_args().out
    unittest.main(argv=[__file__], verbosity=2)
