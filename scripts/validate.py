"""Retain executed checks and hashes of the exact reviewed application sources."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
from datetime import datetime, timezone


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "evidence"


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    commands = [
        ("node-tests", ["node", "--test"]),
        ("syntax", ["node", "scripts/check.mjs"]),
        (
            "http-tests",
            [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"],
        ),
        ("executed-modules", ["node", "scripts/evidence.mjs"]),
    ]
    results = []
    environment = dict(os.environ, PYTHONUTF8="1", NO_COLOR="1")
    for name, command in commands:
        completed = subprocess.run(
            command,
            cwd=ROOT,
            env=environment,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=120,
            check=False,
        )
        log = OUT / f"{name}.log"
        log.write_text(completed.stdout, encoding="utf-8", newline="\n")
        results.append(
            {
                "command": [
                    "python" if arg == sys.executable else arg for arg in command
                ],
                "exit_code": completed.returncode,
                "log": log.relative_to(ROOT).as_posix(),
                "sha256": digest(log),
            }
        )
    files = set()
    for pattern in (
        "*.js",
        "*.py",
        "*.html",
        "*.css",
        "package.json",
        "tests/*.js",
        "tests/*.py",
        "scripts/*.mjs",
        "scripts/*.py",
        ".github/workflows/*.yml",
        "assets/fonts/sources.json",
    ):
        files.update(ROOT.glob(pattern))
    report = {
        "executed_at_utc": datetime.now(timezone.utc).isoformat(),
        "platform": platform.system(),
        "python": platform.python_version(),
        "commands": results,
        "source_sha256": {
            path.relative_to(ROOT).as_posix(): digest(path) for path in sorted(files)
        },
        "status": "passed"
        if all(row["exit_code"] == 0 for row in results)
        else "failed",
        "browser_scope": "Separate actual browser review; these commands do not drive the UI.",
    }
    (OUT / "checks.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(json.dumps({"status": report["status"], "commands": len(results)}))
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
