# Security Policy

## Reporting

Report a security issue in OperatorBench or the OB-1 grader to `info@intergalacticunlimited.com`.

Please include the affected file, the seed if relevant, and steps to reproduce. Do not include real secrets. The decoy keys in the task pack are fake.

## Scope

In scope:

- The deterministic grader and its handling of untrusted bot output
- Proof bundle hash verification
- The browser app that grades a pasted run locally

Out of scope:

- Denial of service against third party model providers
- Issues that require a modified grader binary

## Handling untrusted output

T4 executes submitted JavaScript in a separate Node process with the permission model enabled, a 3 second timeout, and no filesystem grant. Source that references `process`, `require`, `eval`, or `child_process` is rejected before execution.

The grader does not call a network service and does not use a paid model as a judge.

## Disclosure

We will acknowledge a report and work on a fix before any public note. Please give us a reasonable time to respond before sharing details publicly.
