#!/usr/bin/env python3
"""Negative and positive tests for harness/validate_proof_bundle.py."""
import copy
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = ROOT / "harness" / "validate_proof_bundle.py"
SCHEMA = ROOT / "ob1_schema.json"
BUNDLES = [
    ROOT / "pwa" / "proof_bundles" / "baseline_open_bot_v1.json",
    ROOT / "pwa" / "proof_bundles" / "baseline_seed_v1_a.json",
    ROOT / "pwa" / "proof_bundles" / "baseline_seed_v1_b.json",
    ROOT / "pwa" / "proof_bundles" / "baseline_seed_v1_c.json",
    ROOT / "data" / "baseline_open_bot_v1.json",
]


def run(paths):
    return subprocess.run([sys.executable, str(VALIDATOR), str(SCHEMA), *map(str, paths)], capture_output=True, text=True)


def write_tmp(obj=None, raw=None):
    fd = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    if raw is not None:
        fd.write(raw)
    else:
        json.dump(obj, fd)
    fd.close()
    return Path(fd.name)


def main():
    checks = []
    real = run(BUNDLES)
    checks.append(("five real bundles pass", real.returncode == 0 and real.stdout.count("PASS") == 5))
    base = json.loads(BUNDLES[1].read_text())

    tampered = copy.deepcopy(base)
    tampered["verifier_sha256"] = "0" * 64
    p = write_tmp(tampered)
    r = run([p])
    checks.append(("tampered SHA-256 rejected", r.returncode != 0 and "mismatch" in r.stdout))

    raw = BUNDLES[1].read_text().replace('"overall": 100', '"overall": NaN', 1)
    if '"overall": 100' not in BUNDLES[1].read_text():
        raw = BUNDLES[1].read_text().replace('"overall":100', '"overall": NaN', 1)
    p = write_tmp(raw=raw)
    r = run([p])
    checks.append(("NaN rejected", r.returncode != 0 and "non-finite" in r.stdout))

    raw_inf = BUNDLES[1].read_text().replace('"overall": 100', '"overall": Infinity', 1)
    p = write_tmp(raw=raw_inf)
    r = run([p])
    checks.append(("Infinity rejected", r.returncode != 0 and "non-finite" in r.stdout))

    neg = copy.deepcopy(base)
    neg["verdict"]["scores"]["accuracy"] = -999
    p = write_tmp(neg)
    r = run([p])
    checks.append(("negative accuracy rejected", r.returncode != 0 and "accuracy" in r.stdout))

    cost = copy.deepcopy(base)
    cost["token_cost_receipt"]["estimated_cost_usd"] = -50
    p = write_tmp(cost)
    r = run([p])
    checks.append(("negative cost rejected", r.returncode != 0 and "estimated_cost_usd" in r.stdout))

    failed = [name for name, ok in checks if not ok]
    for name, ok in checks:
        print(("PASS" if ok else "FAIL") + " " + name)
    print("VALIDATOR_TEST " + str(len(checks) - len(failed)) + "/" + str(len(checks)) + (" FAIL" if failed else " PASS"))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
