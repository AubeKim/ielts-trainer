"""Small reproducible checks. These tests use no model and make no network calls."""

import argparse
import contextlib
import hashlib
import io
import json
import tempfile
import unittest
import wave
import zipfile
from pathlib import Path

import numpy as np
from build import make_parts, source, transcript
from match_audio import TranscriptIndex, decide, infer, phrases, run
from pack_matched import build as pack


class BankTests(unittest.TestCase):
    def test_questions(self):
        parts = make_parts()
        q = [q for part in parts for group in part["groups"] for q in group["questions"]]
        self.assertEqual(list(range(1, 41)), [i["n"] for i in q])
        self.assertEqual(len(set(i["id"] for i in q)), 40)
        self.assertTrue(all(i["answers"] and i["answers"][0] for i in q))
        self.assertEqual("GDAEHB", "".join(i["answers"][0] for i in q[14:20]))
        self.assertEqual("BEDE", "".join(i["answers"][0] for i in q[20:24]))
        self.assertEqual("EGBCHD", "".join(i["answers"][0] for i in q[24:30]))

    def test_pauses_and_transcripts(self):
        for i, gaps in enumerate(([28, 27, 30], [30, 30, 30], [35, 35, 30], [55]), 1):
            lines = list(source(i))
            self.assertEqual([x.gap for x in lines if x.gap > 5], gaps)
            self.assertGreater(len(transcript(lines)), 2000)
            self.assertFalse(any("transfer" in x.text.lower() for x in lines if x.who == "N"))
        self.assertLess(list(source(4))[-1].gap, 1)


class AudioTests(unittest.TestCase):
    def test_names(self):
        cases = [
            ("Cambridge IELTS 20 Academic Test 1 Part 4.mp3", 400, "C20-T1-P4"),
            ("剑桥雅思21 第2套 第3部分.m4a", 390, "C21-T2-P3"),
            ("C20-T1.mp3", 1480, "C20-T1-FULL"),
            ("C18T2S3.mp3", 430, "C18-T2-P3"),
            ("C20-1-3.mp3", 440, "C20-T1-P3"),
            ("20/01/03.mp3", 420, "C20-T1-P3"),
            ("C19-T3/04.mp3", 413, "C19-T3-P4"),
            ("IELTS_19/TEST_4/ PART-1.m4a", 313, "C19-T4-P1"),
            ("C19-T3-L-S1.mp3", 400, "C19-T3-P1"),
            ("ORIG-T1/p3.mp3", 472, "ORIG-T1-P3"),
            ("C21-T1-FULL/P0.mp3", 1850, "C21-T1-FULL"),
        ]
        for name, duration, expected in cases:
            self.assertEqual(infer(name, duration)[0]["slot"], expected)
        self.assertEqual(infer("P4.mp3", 390, "C20-T1")[0]["slot"], "C20-T1-P4")
        self.assertIsNone(infer("Track 14.mp3", 350)[0]["slot"])
        self.assertEqual(infer("C20-2-4.mp3", 433, "C20-T1")[0]["slot"], "C20-T2-P4")
        self.assertTrue(infer("C20-2-4.mp3", 433, "C20-T1")[1])
        self.assertTrue(infer("C18-T2-P1.mp3", 370, "C20-T1")[1])
        self.assertTrue(infer("C19-T4-P4.mp3", 2071)[1])

    def test_endings(self):
        self.assertTrue(phrases("You now have ten minutes to transfer your answers."))
        self.assertTrue(phrases("You have 2 minutes to check your answers."))
        self.assertTrue(phrases("You will hear the recording twice."))
        self.assertFalse(phrases("You have half a minute to check your answers."))

    def test_order_and_evidence(self):
        x = [{"paper": "C21-T1", "part": i} for i in range(1, 5)]
        self.assertEqual(decide(x, True), "C21-T1-FULL")
        self.assertEqual(decide(x * 2, True), None)
        self.assertEqual(decide(x[:-1], True), None)
        self.assertEqual(decide(x[0:1] * 2, False), "C21-T1-P1")
        self.assertEqual(decide(x[0:1], False), None)
        self.assertEqual(decide(x[1:3], False), None)

    def test_lookup(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "ORIG-T1"
            root.mkdir()
            entries = [dict(n=i, transcript=transcript(source(i))) for i in range(1, 5)]
            (root / "listening.json").write_text(json.dumps(entries), encoding="utf8")
            idx = TranscriptIndex([root.parent])
            for i, entry in enumerate(entries, 1):
                excerpt = " ".join(entry["transcript"].split()[100:175]).replace("the ", "")
                self.assertEqual(idx.closest(excerpt)["part"], i)
            self.assertIsNone(
                idx.closest(
                    "This fragment has nothing in common with the materials we are searching."
                )
            )

    def test_decode_archive_and_invalid_files(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "C20-T1"
            root.mkdir()
            x = np.sin(np.arange(32000) * 0.12)

            def wav(signal):
                buf = io.BytesIO()
                with wave.open(buf, "wb") as w:
                    w.setnchannels(1)
                    w.setframerate(16000)
                    w.setsampwidth(2)
                    w.writeframes((signal * 8191).astype("<i2").tobytes())
                return buf.getvalue()

            a = wav(x)
            (root / "p1.wav").write_bytes(a)
            (root / "p3.wav").write_bytes(wav(x * 0.0))
            (root / "p4.mp3").write_bytes(b"Not a recording")
            impulse = np.zeros_like(x)
            impulse[len(x) // 2] = 0.8
            (root / "single-click.wav").write_bytes(wav(impulse))
            with zipfile.ZipFile(root / "records.zip", "w") as archive:
                archive.writestr("folder/s2.wav", a)
            args = argparse.Namespace(asr=None, bank=[], audio=[root], hint="")
            output = run(args)["files"]
            self.assertEqual(len(output), 5)
            self.assertEqual(sum(r["status"] == "重复音频" for r in output), 1)
            self.assertEqual(sum(r["status"] == "无法使用" for r in output), 3)
            self.assertEqual(output[0]["seconds"], 2.0)
            self.assertEqual(output[0]["nameHint"]["slot"], "C20-T1-P1")
            self.assertEqual((root / "p1.wav").read_bytes(), a)


class PrivatePackTests(unittest.TestCase):
    def setUp(self):
        # A local, disposable fixture tests file handling only.
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.recordings = self.root / "tracks"
        self.recordings.mkdir()
        self.file = self.recordings / "p1.wav"
        with wave.open(str(self.file), "wb") as w:
            w.setnchannels(1)
            w.setframerate(16000)
            w.setsampwidth(2)
            w.writeframes((np.sin(np.arange(32000) * 0.12) * 8191).astype("<i2").tobytes())
        self.bank = self.root / "private.json"
        self.report = self.root / "report.json"
        self.target = self.root / "prepared.zip"
        entry = {
            "id": "FIXTURE-T1",
            "book": "FIXTURE",
            "source": "custom",
            "listening": [{"n": 1, "title": "Test only", "transcript": transcript(source(1))}],
        }
        self.bank.write_text(json.dumps({"version": 1, "papers": [entry]}), encoding="utf-8")
        idx = TranscriptIndex([self.bank])
        sample = {"where": "正文", "match": {"paper": "FIXTURE-T1", "part": 1}}
        self.row = {
            "file": "tracks/p1.wav",
            "status": "语音抽样匹配",
            "warnings": [],
            "speechHint": "FIXTURE-T1-P1",
            "sampleChecks": [sample, sample],
            "scriptHash": idx.signatures["FIXTURE-T1-P1"],
            "sha256": hashlib.sha256(self.file.read_bytes()).hexdigest(),
        }
        self.write_report()
        self.args = argparse.Namespace(
            bank=self.bank,
            report=self.report,
            audio=[self.recordings],
            book=None,
            output=self.target,
        )

    def write_report(self):
        self.report.write_text(json.dumps({"files": [self.row]}), encoding="utf-8")

    def test_build_and_read_back(self):
        with contextlib.redirect_stdout(io.StringIO()):
            sums = pack(self.args)
        with zipfile.ZipFile(self.target) as z:
            self.assertEqual(
                set(z.namelist()), {"bank.json", "audio/FIXTURE-T1/p1.wav", "checksums.json"}
            )
            self.assertEqual(z.read("audio/FIXTURE-T1/p1.wav"), self.file.read_bytes())
            self.assertEqual(json.loads(z.read("checksums.json")), sums)
        with self.assertRaises(FileExistsError):
            pack(self.args)

    def test_only_question_data_from_source_archive(self):
        archive = self.root / "source.zip"
        body = self.bank.read_bytes()
        with zipfile.ZipFile(archive, "w") as z:
            z.writestr("bank.json", body)
            z.writestr("media.json", "[]")
            z.writestr("history.json", '{"attempts":[]}')
            z.writestr(
                "checksums.json", json.dumps({"bank.json": hashlib.sha256(body).hexdigest()})
            )
        self.args.bank = archive
        with contextlib.redirect_stdout(io.StringIO()):
            pack(self.args)
        with zipfile.ZipFile(self.target) as packed:
            self.assertNotIn("history.json", packed.namelist())
            self.assertNotIn("media.json", packed.namelist())

    def test_reject_stale_file_and_warning(self):
        self.file.write_bytes(b"modified")
        with self.assertRaises(ValueError):
            pack(self.args)
        self.assertFalse(self.target.exists())
        self.row["warnings"] = ["Please check intro"]
        self.write_report()
        with self.assertRaises(ValueError):
            pack(self.args)
        self.assertFalse(self.target.exists())

    def test_reject_stale_transcript(self):
        self.row["scriptHash"] = "invalid"
        self.write_report()
        with self.assertRaises(ValueError):
            pack(self.args)
        self.assertFalse(self.target.exists())


if __name__ == "__main__":
    unittest.main()
