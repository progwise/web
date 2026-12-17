"""Verify an age archive in memory. Write only to an explicitly requested new file."""

import argparse
import hashlib
import hmac
from pathlib import Path
import sqlite3
import subprocess


def verify(data, expected=None, synthetic=False):
    if expected and not hmac.compare_digest(hashlib.sha256(data).hexdigest(), expected):
        raise ValueError("SHA-256 mismatch")
    if not data.startswith(b"SQLite format 3\0"):
        raise ValueError("Expected SQLite")
    db = sqlite3.connect(":memory:")
    try:
        # deserialize() cannot open WAL mode. Change the in-memory check copy only.
        if data[18:20] == b"\x02\x02":
            data = data[:18] + b"\x01\x01" + data[20:]
        db.execute("PRAGMA temp_store=MEMORY")
        db.deserialize(data)
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError("SQLite integrity check failed")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Foreign key violation")
        if synthetic:
            if db.execute("SELECT value FROM synthetic_test").fetchall() != [(42,)]:
                raise ValueError("Wrong fixture")
        else:
            required = {
                "contacts",
                "bookings",
                "requests",
                "limits",
                "conversations",
                "consultation_focus",
                "mail_usage",
            }
            tables = {
                r[0]
                for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
            }
            if not required <= tables:
                raise ValueError("Booking tables missing")
    finally:
        db.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    p.add_argument("--identity", type=Path, required=True)
    p.add_argument("--sha256", help="Expected digest of the original plaintext")
    p.add_argument("--synthetic", action="store_true")
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    if args.synthetic and args.output:
        p.error("Synthetic tests are memory-only")
    data = subprocess.check_output(
        ["age", "-d", "-i", str(args.identity.resolve()), str(args.archive.resolve())]
    )
    verify(data, args.sha256, args.synthetic)
    if args.output:
        # Exclusive creation protects the current database from accidental overwrite.
        import os

        os.umask(0o077)
        with args.output.open("xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
    print("Verified archive and SQLite contents")
