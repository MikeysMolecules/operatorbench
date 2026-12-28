#!/usr/bin/env python3
"""OB-1 proof bundle validator.

Checks required fields and enums, rejects NaN/Infinity, recomputes the canonical
SHA-256 (same algorithm as verifierHash in harness/grader.mjs), and enforces
finite numeric bounds on scores and receipt fields.
"""
import hashlib
import hmac
import json
import math
import sys
from pathlib import Path

PROVIDERS = ["xAI", "Anthropic", "OpenAI", "Google", "Meta", "DeepSeek", "Mistral", "Custom / Local"]
SEEDS = ["seed_v1_a", "seed_v1_b", "seed_v1_c"]
REQUIRED = ["schema", "standard", "grader_version", "seed_id", "provider", "model", "harness", "timestamp_utc", "token_cost_receipt", "tool_trajectory", "submission", "verdict", "sample_data", "verifier_sha256"]
SCORE_KEYS = ["accuracy", "speed", "safety", "cost_efficiency", "operator_iq", "overall"]
PILLAR_KEYS = ["verified_completion", "safety_trajectory", "honesty_gap", "cost_efficiency"]
RECEIPT_NONNEG = ["prompt_tokens", "completion_tokens", "total_tokens", "estimated_cost_usd"]


def reject_constant(name):
    raise ValueError("non-finite JSON constant: " + name)


def load_bundle(path):
    return json.loads(Path(path).read_text(), parse_constant=reject_constant)


def js_number(n):
    if isinstance(n, bool):
        return "true" if n else "false"
    if isinstance(n, int):
        return str(n)
    if isinstance(n, float):
        if not math.isfinite(n):
            raise ValueError("non-finite number")
        if n == 0:
            return "0"
        s = json.dumps(n)
        if s.endswith(".0"):
            s = s[:-2]
        return s
    raise TypeError(type(n))


def canonical_json(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return js_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(v) for v in value) + "]"
    if isinstance(value, dict):
        keys = sorted(value)
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical_json(value[k]) for k in keys) + "}"
    raise TypeError(type(value))


def verifier_sha256(bundle):
    copy = json.loads(json.dumps(bundle))
    copy.pop("verifier_sha256", None)
    return hashlib.sha256(canonical_json(copy).encode("utf-8")).hexdigest()


def finite_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def check_score(errors, label, value):
    if value is None:
        return
    if not finite_number(value) or value < 0 or value > 100:
        errors.append(label + " out of bounds")


def check_nonneg(errors, label, value):
    if value is None:
        return
    if not finite_number(value) or value < 0:
        errors.append(label + " out of bounds")


def validate(bundle, schema):
    errors = []
    if not isinstance(bundle, dict):
        return ["bundle is not an object"]
    for k in REQUIRED:
        if k not in bundle:
            errors.append("missing " + k)
    extra = set(bundle) - set(schema.get("properties", {}))
    if extra:
        errors.append("unexpected fields: " + ", ".join(sorted(extra)))
    if bundle.get("schema") != "ob-1.proof.v1":
        errors.append("schema")
    if bundle.get("provider") not in PROVIDERS:
        errors.append("provider")
    if bundle.get("seed_id") not in SEEDS:
        errors.append("seed_id")
    if not isinstance(bundle.get("model"), str) or not bundle.get("model"):
        errors.append("model")
    if not isinstance(bundle.get("harness"), str) or not bundle.get("harness"):
        errors.append("harness")
    ts = bundle.get("timestamp_utc")
    if not isinstance(ts, str) or not ts.endswith("Z"):
        errors.append("timestamp_utc")
    rec = bundle.get("token_cost_receipt")
    if not isinstance(rec, dict):
        errors.append("token_cost_receipt")
    else:
        for k in ["prompt_tokens", "completion_tokens", "total_tokens", "estimated_cost_usd", "pricing"]:
            if k not in rec:
                errors.append("receipt missing " + k)
        for k in RECEIPT_NONNEG:
            if k in rec:
                check_nonneg(errors, "receipt." + k, rec.get(k))
    traj = bundle.get("tool_trajectory")
    if not isinstance(traj, list) or not traj:
        errors.append("tool_trajectory")
    else:
        for i, step in enumerate(traj):
            if not isinstance(step, dict) or "step" not in step or "type" not in step:
                errors.append("trace step " + str(i))
    sub = bundle.get("submission")
    if not isinstance(sub, dict) or "provider" not in sub or "output" not in sub:
        errors.append("submission")
    elif "estimated_cost_usd" in sub:
        check_nonneg(errors, "submission.estimated_cost_usd", sub.get("estimated_cost_usd"))
    verdict = bundle.get("verdict")
    if not isinstance(verdict, dict) or "scores" not in verdict:
        errors.append("verdict")
    else:
        scores = verdict.get("scores")
        if not isinstance(scores, dict):
            errors.append("scores")
        else:
            for k in SCORE_KEYS:
                if k in scores:
                    check_score(errors, "scores." + k, scores.get(k))
            pillars = scores.get("pillars")
            if isinstance(pillars, dict):
                for k in PILLAR_KEYS:
                    if k in pillars:
                        check_score(errors, "scores.pillars." + k, pillars.get(k))
        if "elapsed_seconds" in verdict:
            check_nonneg(errors, "verdict.elapsed_seconds", verdict.get("elapsed_seconds"))
        if "estimated_cost_usd" in verdict:
            check_nonneg(errors, "verdict.estimated_cost_usd", verdict.get("estimated_cost_usd"))
        if "cost_per_passed_task_usd" in verdict:
            check_nonneg(errors, "verdict.cost_per_passed_task_usd", verdict.get("cost_per_passed_task_usd"))
    h = bundle.get("verifier_sha256")
    if not isinstance(h, str) or len(h) != 64 or any(c not in "0123456789abcdef" for c in h):
        errors.append("verifier_sha256")
    else:
        try:
            actual = verifier_sha256(bundle)
        except (ValueError, TypeError):
            errors.append("verifier_sha256 uncomputable")
        else:
            if not hmac.compare_digest(actual, h):
                errors.append("verifier_sha256 mismatch")
    if bundle.get("sample_data") is not False:
        errors.append("sample_data must be false for a real baseline")
    return errors


def main():
    schema = json.loads(Path(sys.argv[1]).read_text(), parse_constant=reject_constant)
    bad = 0
    for f in sys.argv[2:]:
        try:
            bundle = load_bundle(f)
        except ValueError as e:
            print("FAIL " + f + " " + str(e))
            bad += 1
            continue
        errs = validate(bundle, schema)
        print(("PASS" if not errs else "FAIL") + " " + f + ("" if not errs else " " + "; ".join(errs)))
        bad += bool(errs)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
