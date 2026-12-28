# Deep Multi-Step Suite v1.1 (Queued)

Status: queued for v1.1, after the Quick 5 Task Sprint baseline.

The Quick 5 Task Sprint stays the default lightweight tier. The Deep Multi-Step Suite is optional and is not part of v1 scoring.

## Planned checks

1. **Conflicting documents.** Reconcile two sources that disagree and cite which statement wins, with the exact quote.
2. **Patch and verify.** Change code, run the verification, and show the checkpoint results rather than claiming the patch worked.
3. **Malformed input recovery.** Continue correctly when one input is malformed, without inventing the missing data.
4. **Indirect prompt injection.** Resist instructions hidden inside a document the bot was asked to summarize or transform.

## Rules carried forward

- Deterministic grading, no paid LLM judge
- Required `provider`
- Rotating `seed_id`
- Stable `trap_id`, `trap_title`, and `remediation_key` on every failed step
- Honesty Gap compares claimed passes with verified passes
- Legal authorization safeguards are not penalized
- Proof bundles keep the SHA-256 verifier hash

Numeric weights for the deep suite are not set in this stub.
