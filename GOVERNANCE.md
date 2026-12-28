# Governance

OperatorBench and the OB-1 standard are maintained by Intergalactic Services Unlimited (ISU).

## License

The project is released under the MIT License. See [LICENSE](LICENSE).

## Decisions

ISU maintains the specification, the task seeds, and the grader. A change to scoring math, checkpoint definitions, provider values, or seed rules is a standard change. It is recorded in the specification and, when scores would change, released under a new grader version.

## Contributions

Contributions are welcome as issues or patches. A contribution should include a deterministic test. Changes that alter a published score must say so.

## Security stewardship

Security reports go to `info@intergalacticunlimited.com`, as described in [SECURITY.md](SECURITY.md).

## Compatibility

OB-1 is platform agnostic. A result is comparable only when it names the same `seed_id`, the same grader version, and a required `provider`.
