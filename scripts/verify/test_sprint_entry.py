"""Offline pilot replay. Requires local Git history for #181 and #182."""
from hashlib import sha256
import json
import unittest

if __package__:
    from . import sprint_entry as check
else:
    import sprint_entry as check


BASE = "38e4af7dfbfb52031d2a83dbbc411dd97d73d22d"
RENTALS = "059a0781b59188dd9e1b725753cfd6470a29c2fb"
INTEGRATED = "c25bf89f593a3a57589587b9ad04fe211cefff89"
PANELS = "73eecb4d9368d596945193f4f604e94b3cb5ffcf"
INITIAL = "3e16adf1d11d3d0cc669cc7915a8e207e880163f638a1bed7514ae0512567647"
ONLY_21 = "6bcf09cdf51c99ceb787b404bbd758bd42f87553ef46f9c04dd2497ea863808a"
ONLY_24 = "4d192d2a798a26fae57525e19d386f1078846273dc6bb51f1d982cea708e5bea"
BOTH = "a2a7667947901d4daebbe792c8317c9b0a70f1039bf65aec0847fe01656fb95e"
E21 = dict(
    path=check.SPRINT, base=BASE, epic=21, before_sha256=INITIAL, after_sha256=ONLY_21,
    before_comment="Rentals — 6 candidates; feeds E26; migration story [gated: N-1]",
    after_comment="Rentals — 5 FR110 stories; 21.6 void; feeds E26",
    keys=["21-1-rentals-activation-and-item-register", "21-2-quick-rental",
          "21-3-grouped-orders-and-lifecycle", "21-4-delivery-notes-and-return-pdfs",
          "21-5-history-availability-and-billing-records"],
)
E24 = dict(
    path=check.SPRINT, base=INTEGRATED, epic=24, before_sha256=ONLY_21, after_sha256=BOTH,
    before_comment="Electrical panels — 3 candidates; E24→E22 merge decided at checkpoint; migration [gated: N-1]",
    after_comment="Independent B2, FR115 / P45. 24.3 void by parallel-run decision.",
    keys=["24-1-panels-activation-and-register-detail",
          "24-2-gruppforteckning-bulk-edit-duplicate-and-print-pdf"],
)


def checked(scope, base, candidate):
    raw = json.dumps(scope).encode()
    return check.verify(raw, sha256(raw).hexdigest(), base, candidate)


class Registration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.before, cls.rentals, cls.both = (
            check.git("cat-file", "blob", f"{commit}:{check.SPRINT}")
            for commit in (BASE, RENTALS, PANELS)
        )

    def test_real_commits(self):
        self.assertEqual(checked(E21, BASE, RENTALS)["keys"], E21["keys"])
        self.assertEqual(check.git("cat-file", "blob", f"{INTEGRATED}:{check.SPRINT}"), self.rentals)
        check.check_registration(E24, self.rentals, self.both)
        # #182 also included independently approved planning artifacts.
        with self.assertRaisesRegex(ValueError, "only the regular sprint"):
            checked(E24, INTEGRATED, PANELS)

    def test_reverse_order_on_sprint_bytes_only(self):
        # Remove the exact first pilot hunk from the combined Git blob.
        def block(blob):
            return blob[blob.index(b"  epic-21:"):blob.index(b"  epic-21-retrospective:")]
        panels = self.both.replace(block(self.rentals), block(self.before))
        check.check_registration(dict(E24, before_sha256=INITIAL, after_sha256=ONLY_24),
                                 self.before, panels)
        check.check_registration(dict(E21, before_sha256=ONLY_24, after_sha256=BOTH),
                                 panels, self.both)
        with self.assertRaisesRegex(ValueError, "stale sprint"):
            check.check_registration(E21, panels, self.both)

    def test_trust_and_lineage(self):
        with self.assertRaisesRegex(ValueError, "scope digest"):
            check.verify(b"{}", "0" * 64, BASE, RENTALS)
        duplicate = b'{"epic":21,"epic":24}'
        with self.assertRaisesRegex(ValueError, "duplicate scope"):
            check.verify(duplicate, sha256(duplicate).hexdigest(), BASE, RENTALS)
        with self.assertRaisesRegex(ValueError, "scope base"):
            checked(E21, INTEGRATED, RENTALS)
        for candidate in (INTEGRATED, PANELS, RENTALS[:8]):
            with self.subTest(candidate=candidate), self.assertRaises(ValueError):
                checked(E21, BASE, candidate)

    def test_scope_and_exact_digests(self):
        for delta in (dict(path="src/scope/manifest.ts"), dict(activation=True),
                      dict(before_comment="stale"), dict(after_comment="new\n  epic-1: done"),
                      dict(after_sha256=INITIAL), dict(epic=True), dict(keys=[])):
            with self.subTest(delta=delta), self.assertRaises(ValueError):
                check.check_registration(dict(E21, **delta), self.before, self.rentals)

    def test_refuse_collisions_even_with_matching_digests(self):
        for row in ("21-1-renamed", "021-1-duplicate", "21-01-alias", "21-1a-split",
                    "21.1", '"21-1-quoted"', "epic-021", "epic-21-retrospective", "<<"):
            def insert(blob):
                return blob.replace(b"development_status:\n", f"development_status:\n  {row}: backlog\n".encode())
            before, after = insert(self.before), insert(self.rentals)
            scope = dict(E21, before_sha256=sha256(before).hexdigest(), after_sha256=sha256(after).hexdigest())
            with self.subTest(row=row), self.assertRaises(ValueError):
                check.check_registration(scope, before, after)

    def test_ambiguous_second_block(self):
        for heading in ("development_status: ", "development_status: # duplicate",
                        "  development_status:", '"development_status":',
                        "? development_status\n:", r'"development\x5fstatus":',
                        "project: duplicate", "'other':"):
            extra = f"\n{heading}\n  epic-21: done\n".encode()
            before, after = self.before + extra, self.rentals + extra
            scope = dict(E21, before_sha256=sha256(before).hexdigest(), after_sha256=sha256(after).hexdigest())
            with self.subTest(heading=heading), self.assertRaisesRegex(ValueError, "one canonical"):
                check.check_registration(scope, before, after)

    def test_disallow_key_aliases_and_wrong_picker_order(self):
        keys = E21["keys"]
        for key in (keys[0], "21-1-other", "21-02-alias", "24-2-other", "21-2a-split"):
            after = self.rentals.replace(keys[1].encode(), key.encode())
            scope = dict(E21, keys=[keys[0], key, *keys[2:]], after_sha256=sha256(after).hexdigest())
            with self.subTest(key=key), self.assertRaises(ValueError):
                check.check_registration(scope, self.before, after)
        lines = [f"  {k}: backlog\n".encode() for k in keys]
        after = self.rentals.replace(b"".join(lines), b"".join(reversed(lines)))
        scope = dict(E21, keys=keys[::-1], after_sha256=sha256(after).hexdigest())
        with self.assertRaisesRegex(ValueError, "picker"):
            check.check_registration(scope, self.before, after)

    def test_no_other_edits_even_if_the_after_digest_agrees(self):
        for old, new in ((b"epic-21: backlog", b"epic-21: in-progress"),
                         (b"quick-rental: backlog", b"quick-rental: done"),
                         (b"quick-rental:", b"renamed:"),
                         (b"epic-20: done", b"epic-20: review"),
                         (b"last_updated:", b"last_modified:"),
                         (b"  epic-21-retrospective:", b"  21-6-void: backlog\n  epic-21-retrospective:")):
            after = self.rentals.replace(old, new)
            scope = dict(E21, after_sha256=sha256(after).hexdigest())
            with self.subTest(old=old), self.assertRaisesRegex(ValueError, "unapproved"):
                check.check_registration(scope, self.before, after)


if __name__ == "__main__":
    unittest.main()
