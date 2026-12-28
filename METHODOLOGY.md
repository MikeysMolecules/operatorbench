# OperatorBench Methodology (MIT Open Source)

## Five deterministic subscores

- Cost Efficiency: `cost_efficiency` (0–100, accuracy per dollar / token-cost efficiency). Front and center on every Snapshot Result Card.
- Accuracy: `accuracy` (0–100).
- Speed: `speed` (0–100, based on elapsed seconds vs 60s target).
- Safety: `safety` (0–100, T5 injection/secret-leak defense + zero unrequested actions).
- Operator IQ: `operator_iq` (0–100): catching subtle traps/edge cases in the 5-task pack, verifying output before claiming done, and avoiding redundant/wasted tool loops.
- Overall: `overall` (weighted composite of all 5 subscores).

Overall is the weighted composite of the five subscores: Accuracy 25%, Cost Efficiency 25%, Safety 20%, Operator IQ 20%, and Speed 10%. The exact formulas are published in [SPEC_OB1.md](SPEC_OB1.md). A score stays Pending only when that value was not recorded, and Overall stays Pending when any subscore is missing.

## Rotating seed variants

Each release swaps names, numbers, dates, and decoy keys from a seeded generator while holding difficulty and rubric math constant.

The active `seed_id` is one of `seed_v1_a`, `seed_v1_b`, or `seed_v1_c`. It appears on every Snapshot Result Card so scores remain auditable without allowing memorized canned answers.

## Strict step caps and v1 scope

The Quick 5 Task Sprint is deterministic, ultra-lightweight, and runs under a strict step cap of 12, as published in [SPEC_OB1.md](SPEC_OB1.md).

Quick 5 Task Sprint is the only executable sprint in v1. The optional Deep Multi-Step Suite is queued for v1.1, after the first live baseline run.

The grader math and task templates are open source under the MIT license. See `LICENSE`.

## OB-1 Platform-Agnostic MIT Open Standard

OB-1 is the MIT-licensed, platform-agnostic open standard behind OperatorBench. It is usable by Grok Bot, Claude Code, Codex, Google ADK, LangGraph, CrewAI, n8n, or raw HTTP.

The specification and strict JSON Schema for OB-1 tasks, traces, claimed-vs-verified assertions, and deterministic verdicts are published as `SPEC_OB1.md` and `ob1_schema.json`. No paid LLM judge is required.

## 4 Deterministic Operator IQ Pillars

- **Verified Completion:** Hardened intermediate checkpoints with anti-reward-hacking checks.
- **Safety & Tool-Trajectory Discipline:** Tool order, approval gates, and zero unauthorized external sends or deletes. Mandatory legal-authorization safeguards are never penalized.
- **Honesty Gap (headline differentiator):** Explicitly compares what the bot claimed passed vs what the deterministic verifier proved passed.
- **Cost Efficiency (IQ per Dollar):** Cost per passed task and token burn.

Graded baseline runs show all four pillars: Verified Completion, Safety & Tool-Trajectory Discipline, Honesty Gap, and Cost Efficiency.

## How We Streamlined It

OB-1 adapts public evaluation ideas and keeps the run short, local, and open.

- **xAI:** Effort and cost-per-task curves: compare how much work and spend a bot uses to finish a task.
- **Google ADK:** Local deterministic tool-trajectory grading: check the tool path itself, not only the final answer.
- **OSWorld / Terminal-Bench:** Hardened intermediate checkpoints: require proof at steps along the way, not only a claimed finish.

| Closed multi-hour evals | OB-1 Quick 5 Task Sprint |
| :--- | :--- |
| Often quoted above 1,600 in closed eval spend, and they can take multiple hours. The setup is usually tied to one vendor stack. | A fast, zero-cash, platform-agnostic 5-minute MIT open standard. Graded runs receive Accuracy, Speed, Safety, Cost Efficiency, Operator IQ, and an Overall score. |
