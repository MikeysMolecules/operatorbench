// Dogfood 5-fix regression checks (offline). Verifies source-level fixes and the
// canonical OB-1 proof bundle downloaded from the browser for the dogfood submission.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gradeRun, buildProofBundle } from "./grader.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const PWA = path.join(ROOT, "pwa");
const read = (p) => fs.readFileSync(p, "utf8");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (!/\.png$/.test(e.name)) out.push(p);
  }
  return out;
}

test("no U+2011 (literal, escape, or entity) in app.js, index.html, or prompt pack", () => {
  for (const f of ["app.js", "index.html", "data/prompt_pack_v1.md"]) {
    const s = read(path.join(PWA, f));
    assert.equal(s.includes("\u2011"), false, f + " literal U+2011");
    assert.equal(/\\u2011/i.test(s), false, f + " escape");
    assert.equal(/&#8209;|&#x2011;/i.test(s), false, f + " entity");
  }
});

test("no 'Rubric weight: pending' anywhere in pwa/", () => {
  for (const f of walk(PWA)) assert.equal(read(f).includes("Rubric weight: pending"), false, f);
});

test("task rubric weights match the 25 OB-1 checkpoints in SPEC_OB1.md", () => {
  const spec = read(path.join(ROOT, "SPEC_OB1.md"));
  assert.match(spec, /5 for T1, 6 for T2, 5 for T3, 4 for T4, and 5 for T5/);
  const app = read(path.join(PWA, "app.js"));
  assert.match(app, /TASK_RUBRIC_WEIGHTS = \{ T1: 0\.20, T2: 0\.24, T3: 0\.20, T4: 0\.16, T5: 0\.20 \}/);
});

test("service worker cache bumped to v14", () => {
  assert.match(read(path.join(PWA, "sw.js")), /var CACHE = "operatorbench-shell-v20";/);
});

test("download no longer emits the card summary", () => {
  const app = read(path.join(PWA, "app.js"));
  assert.equal(app.includes("scores_status"), false);
  assert.match(app, /subtle\.digest\("SHA-256"/);
  assert.match(read(path.join(PWA, "grader.js")), /buildProofBundle: buildProofBundle/);
});

test("embedded interpreter stays byte-identical to harness/t4_interp.js", () => {
  const t = read(path.join(HERE, "t4_interp.js"));
  const body = t.slice(0, t.indexOf("\nif (typeof module !== \"undefined\" && module.exports) {"));
  assert.ok(read(path.join(PWA, "grader.js")).includes(body));
});

test("no innerHTML assignment in pwa scripts", () => {
  for (const f of walk(PWA).filter((x) => x.endsWith(".js"))) {
    assert.equal(/\.innerHTML\s*=/.test(read(f)), false, f);
  }
});

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ob-dogfood-"));
after(() => { fs.rmSync(TMP, { recursive: true, force: true }); });
const BUNDLE = path.join(TMP, "dogfood_bundle.json");
{
  const dog = JSON.parse(read(path.join(ROOT, "proof", "grokbot_dogfood_submission.json")));
  const submission = {
    provider: "xAI",
    model: "grok-bot-live",
    harness: "Grok Bot",
    bot_name: "Grok Bot",
    seed_id: "seed_v1_a",
    output: JSON.stringify(dog, null, 2),
    elapsed_seconds: 48.6,
    // v8 scoring honesty: the dogfood cost was left blank, so it is unknown (null), not 0.
    estimated_cost_usd: null,
  };
  const verdict = gradeRun(submission);
  const stamp = "2026-12-28T03:15:25.265Z";
  const bundle = buildProofBundle({
    seed_id: "seed_v1_a",
    provider: "xAI",
    model: "grok-bot-live",
    harness: "Grok Bot",
    timestamp_utc: stamp,
    token_cost_receipt: { prompt_tokens: null, completion_tokens: null, total_tokens: null, estimated_cost_usd: null, pricing: "not recorded" },
    tool_trajectory: [{ step: 1, type: "local_grade", name: "browser_grader", status: "ok", finished_at_utc: stamp }],
  }, submission, verdict);
  fs.writeFileSync(BUNDLE, JSON.stringify(bundle, null, 2) + "\n");
}

test("browser-downloaded dogfood bundle passes node harness/grader.mjs --verify", () => {
  const r = spawnSync(process.execPath, [path.join(HERE, "grader.mjs"), "--verify", BUNDLE], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(JSON.parse(r.stdout).verifier_sha256_ok, true);
});

test("browser-downloaded dogfood bundle passes validate_proof_bundle.py", () => {
  const r = spawnSync("python3", [path.join(HERE, "validate_proof_bundle.py"), path.join(ROOT, "ob1_schema.json"), BUNDLE], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^PASS /);
});

test("browser-downloaded dogfood bundle keeps blank cost null (Pending) and full pass", () => {
  const b = JSON.parse(read(BUNDLE));
  assert.equal(b.schema, "ob-1.proof.v1");
  assert.equal(b.standard, "OB-1");
  assert.equal(b.submission.estimated_cost_usd, null);
  assert.equal(b.verdict.estimated_cost_usd, null);
  assert.equal(b.verdict.scores.cost_efficiency, null);
  assert.equal(b.verdict.scores.pillars.cost_efficiency, null);
  assert.equal(b.verdict.scores.overall, null);
  assert.equal(b.token_cost_receipt.pricing, "not recorded");
  assert.equal(b.verdict.verified_passed, 5);
  assert.equal(b.verdict.checkpoints_passed, 25);
  assert.equal(b.verdict.failed_traps.length, 0);
  assert.equal(b.sample_data, false);
  assert.equal("scores_status" in b, false);
  const dog = JSON.parse(read(path.join(ROOT, "proof", "grokbot_dogfood_submission.json")));
  assert.deepEqual(JSON.parse(b.submission.output), dog);
});

test("tampered browser bundle fails both verifiers", () => {
  const b = JSON.parse(read(BUNDLE));
  b.verdict.scores.overall = 1;
  const tmp = path.join(TMP, "tampered_bundle.json");
  fs.writeFileSync(tmp, JSON.stringify(b));
  const n = spawnSync(process.execPath, [path.join(HERE, "grader.mjs"), "--verify", tmp], { encoding: "utf8" });
  assert.equal(n.status, 1);
  const p = spawnSync("python3", [path.join(HERE, "validate_proof_bundle.py"), path.join(ROOT, "ob1_schema.json"), tmp], { encoding: "utf8" });
  assert.equal(p.status, 1);
});

test("explicit 0 cost dogfood bundle still records 0 and scores Cost Efficiency 100", () => {
  const dog = JSON.parse(read(path.join(ROOT, "proof", "grokbot_dogfood_submission.json")));
  const submission = {
    provider: "xAI", model: "grok-bot-live", harness: "Grok Bot", bot_name: "Grok Bot", seed_id: "seed_v1_a",
    output: JSON.stringify(dog, null, 2), elapsed_seconds: 48.6, estimated_cost_usd: 0,
  };
  const verdict = gradeRun(submission);
  assert.equal(verdict.estimated_cost_usd, 0);
  assert.equal(verdict.scores.cost_efficiency, 100);
  const o = verdict.scores.overall;
  assert.ok(typeof o === "number" && Number.isFinite(o) && o >= 0 && o <= 100);
  const stamp = "2026-12-28T03:15:25.265Z";
  const bundle = buildProofBundle({
    seed_id: "seed_v1_a", provider: "xAI", model: "grok-bot-live", harness: "Grok Bot", timestamp_utc: stamp,
    token_cost_receipt: { prompt_tokens: null, completion_tokens: null, total_tokens: null, estimated_cost_usd: 0, pricing: "free" },
    tool_trajectory: [{ step: 1, type: "local_grade", name: "browser_grader", status: "ok", finished_at_utc: stamp }],
  }, submission, verdict);
  const f = path.join(TMP, "dogfood_bundle_cost0.json");
  fs.writeFileSync(f, JSON.stringify(bundle, null, 2) + "\n");
  const n = spawnSync(process.execPath, [path.join(HERE, "grader.mjs"), "--verify", f], { encoding: "utf8" });
  assert.equal(n.status, 0, n.stdout + n.stderr);
  const py = spawnSync("python3", [path.join(HERE, "validate_proof_bundle.py"), path.join(ROOT, "ob1_schema.json"), f], { encoding: "utf8" });
  assert.equal(py.status, 0, py.stdout + py.stderr);
});
