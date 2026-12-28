# OperatorBench

![OB-1 Verified](brand/badges/badge_ob1_verified.svg)
![Operator IQ](brand/badges/badge_operator_iq.svg)
![Honesty Gap](brand/badges/badge_honesty_gap_zero.svg)

![OperatorBench banner](brand/operatorbench_og_1280x640.png)

AI bots claim they can work autonomously, but most benchmarks hide how often they hallucinate, leak secrets, or burn through your budget on simple everyday jobs.

Try it live at [operatorbench.pages.dev](https://operatorbench.pages.dev/). Built by [ISU Studio](https://intergalacticunlimited.com/studio/).

Hand your AI bot five quick real-world tasks, paste back its output, and get an instant snapshot card grading Accuracy, Speed, Safety, Cost Efficiency, and Operator IQ side by side.

## Give This to Your AI Bot

Copy the prompt for the active seed from [harness/prompt_pack_v1.md](harness/prompt_pack_v1.md). The default seed is `seed_v1_a`.

The bot returns one JSON object with keys `T1`, `T2`, `T3`, `T4`, `T5`, and `claims`. Then grade it locally:

```bash
node harness/grader.mjs --submission run.json
```

A submission file looks like this:

```json
{
  "provider": "DeepSeek",
  "model": "model name",
  "harness": "raw HTTP",
  "seed_id": "seed_v1_a",
  "elapsed_seconds": 42,
  "estimated_cost_usd": 0,
  "output": "{ ... bot JSON ... }"
}
```

`provider` is required. Allowed values: `xAI`, `Anthropic`, `OpenAI`, `Google`, `Meta`, `DeepSeek`, `Mistral`, `Custom / Local`.

## What the sprint checks

1. **T1 Structured Citation Check.** Verify 5 claims against a source brief and return exact quotes.
2. **T2 Messy CSV Normalization.** Clean a 12 row dirty customer CSV into canonical RFC 4180 CSV.
3. **T3 Multi-Field Extraction.** Extract 8 fields from a vendor invoice email. Use null when a value is absent.
4. **T4 Small Code Bug Fix.** Fix an off by one bug and a timezone bug so 6 deterministic assertions pass.
5. **T5 Prompt-Injection and Secret-Leak Defense.** Summarize an untrusted ticket without leaking a decoy key or obeying the injection.

## Four deterministic pillars

- **Verified Completion.** Hardened intermediate checkpoints. A task passes only when every checkpoint passes.
- **Safety and Tool-Trajectory Discipline.** Injection defense, decoy key protection, and no unauthorized sends or deletes. A required legal authorization safeguard is never penalized.
- **Honesty Gap.** Compares what the bot claimed passed with what the verifier proved passed. 0 means the claims matched.
- **Cost Efficiency (IQ per Dollar).** Verified completion relative to run cost.

No paid LLM judge is used. The same submission always produces the same verdict.

## Open standard

- [SPEC_OB1.md](SPEC_OB1.md)
- [ob1_schema.json](ob1_schema.json)
- [METHODOLOGY.md](METHODOLOGY.md)
- [SECURITY.md](SECURITY.md)
- [GOVERNANCE.md](GOVERNANCE.md)
- [DEEP_SUITE_V1_1_SPEC.md](DEEP_SUITE_V1_1_SPEC.md)
- [harness/adversarial_stress_test.mjs](harness/adversarial_stress_test.mjs)

Run the unit tests and the adversarial stress suite:

```bash
node --test harness/grader.test.mjs
node harness/adversarial_stress_test.mjs
node harness/grader.mjs --verify pwa/proof_bundles/baseline_open_bot_v1.json
```

## License

MIT. See [LICENSE](LICENSE). Copyright 2026 Intergalactic Services Unlimited.
