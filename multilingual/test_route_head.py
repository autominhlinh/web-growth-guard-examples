"""Deterministic controls. Run browser_trial.py separately with Chromium."""
from dataclasses import replace
import json
import unittest

from route_head import CODES, Target, compare, document_id, observe, validate

ORIGIN = "https://example.invalid"
EN, FR = ORIGIN + "/en/", ORIGIN + "/fr/"
DEST = Target(FR, "Lanterne", "fr", {"en": EN, "fr": FR}, title="Lanterne")
GOOD = dict(stamp=1, url=FR, ready=True, lang="fr", title=True, indexable=True,
            canonical=[FR], alternates=[["en", EN], ["fr", FR]])


class Page:
    def __init__(self, *frames):
        self.frames = iter(frames)

    def evaluate(self, script, args=None):
        if args is None:
            return 1
        return next(self.frames)

    def wait_for_timeout(self, delay):
        pass


def report(delta=None, *, first=None, client=True, target=DEST):
    frame = dict(GOOD, **(delta or {}))
    page = Page(frame if first is None else dict(GOOD, **first), frame)
    return observe(page, target, same_document=document_id(page) if client else None, offsets=(0, 1))


class HeadTests(unittest.TestCase):
    def test_clear(self):
        self.assertEqual(report({"alternates": GOOD["alternates"][::-1]})["verdict"], "CLEAR")
        self.assertEqual(CODES, dict(CLEAR=0, REVIEW=1, BLOCK=2, UNVERIFIED=3))

    def test_duplicate_same_target(self):
        result = report(dict(canonical=[FR, FR], alternates=GOOD["alternates"] * 2))
        self.assertEqual(result["verdict"], "BLOCK")
        self.assertEqual(result["samples"][-1]["findings"], ["CANONICAL_DUPLICATE", "ALTERNATE_DUPLICATE"])

    def test_delayed_breakage(self):
        result = report(dict(canonical=[EN, FR]), first={})
        self.assertEqual(result["verdict"], "BLOCK")
        self.assertEqual(result["samples"][0]["findings"], [])
        self.assertEqual(result["samples"][1]["findings"], ["CANONICAL_DUPLICATE", "CANONICAL_TARGET"])

    def test_recovered(self):
        result = report(first=dict(canonical=[]))
        self.assertEqual(result["verdict"], "REVIEW")
        self.assertEqual(result["samples"][0]["findings"], ["CANONICAL_MISSING"])
        self.assertFalse(result["samples"][1]["findings"])

    def test_bad_targets_and_robots(self):
        result = report(dict(title=False, alternates=[["de", FR], ["fr", EN]],
                             lang="nl", indexable=False))
        self.assertEqual(result["samples"][0]["findings"],
                         ["ALTERNATE_MISSING", "ALTERNATE_UNEXPECTED", "ALTERNATE_TARGET",
                          "LANGUAGE", "INDEXING", "TITLE"])

    def test_intentional_fallback(self):
        target = replace(DEST, language="en", canonical=EN, indexable=False, alternates={}, title=None)
        self.assertEqual(report(dict(canonical=[EN], indexable=False, alternates=[], lang="en"),
                                target=target)["verdict"], "CLEAR")

    def test_missing_evidence(self):
        for delta in [dict(ready=False), dict(url=EN), dict(stamp=2)]:
            self.assertEqual(report(delta, first={})["verdict"], "UNVERIFIED")

    def test_direct_and_client(self):
        broken = dict(canonical=[])
        for a, b, scope in [(None, None, "NEITHER"), (broken, None, "DIRECT_ONLY"),
                            (None, broken, "CLIENT_ONLY"), (broken, broken, "DIRECT_ALSO"),
                            (broken, dict(ready=False), "INCOMPLETE")]:
            self.assertEqual(compare(report(a, client=False), report(b))["scope"], scope)
        with self.assertRaises(ValueError):
            compare(report(client=False), report(client=False))

    def test_incomplete_evidence_is_never_clear(self):
        with self.assertRaises(ValueError):
            compare({"verdict": "CLEAR"}, {"verdict": "CLEAR"})
        result = compare(report(client=False), {"verdict": "UNVERIFIED", "reason": "VISIT_INCOMPLETE"})
        self.assertEqual(result["verdict"], "UNVERIFIED")

    def test_policy(self):
        for item in [dict(url="https://example.invalid/#fr"), dict(canonical="guide"),
                     dict(heading=""), dict(language=""), dict(indexable=1),
                     dict(alternates={"en": FR, "EN": EN}), dict(alternates={"x-default": ""})]:
            with self.assertRaises(ValueError):
                validate(replace(DEST, **item))

    def test_samples_bounded(self):
        for offsets in [(), (0,), (0, 1, 1), (0, 2, 1), (1, 2), (0, 10001), (0, False)]:
            with self.assertRaises(ValueError):
                observe(Page(), DEST, offsets=offsets)

    def test_private_values_stay_out(self):
        marker = "do-not-copy"
        result = report(dict(lang=marker, canonical=[FR + marker], alternates=[[marker, EN]]))
        self.assertEqual(result["verdict"], "BLOCK")
        self.assertNotIn(marker, json.dumps(result))
        self.assertNotIn(ORIGIN, json.dumps(result))


if __name__ == "__main__":
    unittest.main()
