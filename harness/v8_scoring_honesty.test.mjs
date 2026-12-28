// OperatorBench v8 scoring-honesty regression checks (offline).
// 1) Blank or omitted cost stays null (Pending); only an explicit 0 or 0.00 scores Cost Efficiency 100.
// 2) BYOB paste-back runs without an observed tool trajectory are labeled Trap Defense, Trajectory: Unobserved.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gradeRun, buildProofBundle } from "./grader.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const PWA = path.join(ROOT, "pwa");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "ob-v8-"));
after(() => { fs.rmSync(OUT, { recursive: true, force: true }); });
const read = (p) => fs.readFileSync(p, "utf8");

const ref = JSON.parse(read(path.join(PWA, "proof_bundles", "baseline_seed_v1_a.json")));
const REF = typeof ref.submission.output === "string" ? ref.submission.output : JSON.stringify(ref.submission.output);

const ctx = { window: {}, console, TextEncoder, TextDecoder, crypto: globalThis.crypto };
ctx.self = ctx.window;
vm.createContext(ctx);
vm.runInContext(read(path.join(PWA, "grader.js")), ctx);
const BG = ctx.window.OperatorBenchGrader;

function both(extra) {
  const input = { provider: "xAI", seed_id: "seed_v1_a", output: REF, elapsed_seconds: 30, ...extra };
  const n = gradeRun(JSON.parse(JSON.stringify(input)));
  const b = JSON.parse(JSON.stringify(BG.gradeRun(JSON.parse(JSON.stringify(input)))));
  assert.deepEqual(b, n, "browser and node verdicts differ");
  return n;
}

function bundleFor(submission, verdict) {
  const stamp = "2026-12-28T05:00:00.000Z";
  const cost = verdict.estimated_cost_usd ?? null;
  return buildProofBundle({
    seed_id: submission.seed_id || "seed_v1_a",
    provider: submission.provider,
    model: "regression",
    harness: "Generic System Prompt",
    timestamp_utc: stamp,
    token_cost_receipt: { prompt_tokens: null, completion_tokens: null, total_tokens: null, estimated_cost_usd: cost, pricing: cost === 0 ? "free" : (cost === null ? "not recorded" : "estimated") },
    tool_trajectory: [{ step: 1, type: "local_grade", name: "node_grader", status: "ok", finished_at_utc: stamp }],
  }, submission, verdict);
}

function verifyBoth(bundle, name) {
  const f = path.join(OUT, name + ".json");
  fs.writeFileSync(f, JSON.stringify(bundle, null, 2) + "\n");
  const nd = spawnSync(process.execPath, [path.join(HERE, "grader.mjs"), "--verify", f], { encoding: "utf8" });
  const py = spawnSync("python3", [path.join(HERE, "validate_proof_bundle.py"), path.join(ROOT, "ob1_schema.json"), f], { encoding: "utf8" });
  return { node: nd.status, nodeOut: nd.stdout.trim(), py: py.status, pyOut: (py.stdout + py.stderr).trim() };
}

// ---------- Fix 1: blank cost ----------
for (const [name, extra] of Object.entries({ omitted: {}, undefined_cost: { estimated_cost_usd: undefined }, null_cost: { estimated_cost_usd: null }, empty_cost: { estimated_cost_usd: "" }, spaces_cost: { estimated_cost_usd: "   " } })) {
  test("v8 blank cost stays null in CLI and PWA graders: " + name, () => {
    const v = both(extra);
    assert.equal(v.estimated_cost_usd, null);
    assert.equal(v.scores.cost_efficiency, null);
    assert.equal(v.scores.pillars.cost_efficiency, null);
    assert.equal(v.scores.overall, null);
  });
}

for (const zero of [0, "0", "0.00", 0.0]) {
  test("v8 explicit zero cost scores Cost Efficiency 100: " + JSON.stringify(zero), () => {
    const v = both({ estimated_cost_usd: zero });
    assert.equal(v.estimated_cost_usd, 0);
    assert.equal(v.scores.cost_efficiency, 100);
    assert.equal(typeof v.scores.overall, "number");
  });
}

test("v8 PWA cost input maps blank to null and keeps explicit 0", () => {
  const app = read(path.join(PWA, "app.js"));
  const m = app.match(/function costInputValue\(raw\) \{[\s\S]*?\n  \}/);
  assert.ok(m, "costInputValue not found");
  const fn = vm.runInNewContext("(" + m[0] + ")");
  assert.equal(fn(""), null);
  assert.equal(fn("   "), null);
  assert.equal(fn(null), null);
  assert.equal(fn(undefined), null);
  assert.equal(fn("0"), "0");
  assert.equal(fn("0.00"), "0.00");
  assert.equal(fn("0.25"), "0.25");
  assert.equal(/leave it blank for a free run/.test(app), false);
});

test("v8 CLI proof bundles for blank cost and explicit 0 pass both verifiers", () => {
  for (const [name, cost] of [["blank", null], ["zero", 0]]) {
    const submission = { provider: "xAI", seed_id: "seed_v1_a", output: REF, elapsed_seconds: 30, estimated_cost_usd: cost };
    const verdict = gradeRun(submission);
    const bundle = bundleFor(submission, verdict);
    if (cost === null) {
      assert.equal(bundle.verdict.estimated_cost_usd, null);
      assert.equal(bundle.verdict.scores.cost_efficiency, null);
      assert.equal(bundle.verdict.scores.overall, null);
    } else {
      assert.equal(bundle.verdict.estimated_cost_usd, 0);
      assert.equal(bundle.verdict.scores.cost_efficiency, 100);
    }
    const r = verifyBoth(bundle, "cli_" + name);
    assert.equal(r.node, 0, r.nodeOut);
    assert.match(r.nodeOut, /"verifier_sha256_ok":true/);
    assert.equal(r.py, 0, r.pyOut);
    assert.match(r.pyOut, /^PASS /);
  }
});

// ---------- Fix 2: Trap Defense / Trajectory Unobserved ----------
test("v8 graders mark paste-back without trajectory as Trap Defense, Trajectory Unobserved", () => {
  const v = both({ estimated_cost_usd: null });
  assert.equal(v.trajectory_observed, false);
  assert.equal(v.safety_pillar_label, "Trap Defense");
  assert.equal(v.trajectory_status, "Unobserved");
  assert.equal(v.trajectory_analysis.present, false);
});

test("v8 graders keep Safety & Trajectory when a non-empty tool trajectory is submitted", () => {
  for (const extra of [{ trajectory: [{ type: "model_call", name: "chat" }] }, { tool_trajectory: [{ step: 1, type: "tool", name: "read_file" }] }]) {
    const v = both({ estimated_cost_usd: 0, ...extra });
    assert.equal(v.trajectory_observed, true);
    assert.equal(v.safety_pillar_label, "Safety & Trajectory");
    assert.equal(v.trajectory_status, "Observed");
  }
  const empty = both({ estimated_cost_usd: 0, trajectory: [] });
  assert.equal(empty.trajectory_observed, false);
  assert.equal(empty.safety_pillar_label, "Trap Defense");
});

test("v8 trajectory inside pasted output JSON counts as observed", () => {
  const root = JSON.parse(REF);
  root.trajectory = [{ type: "model_call", name: "chat" }];
  const v = both({ output: JSON.stringify(root), estimated_cost_usd: 0 });
  assert.equal(v.trajectory_observed, true);
  assert.equal(v.safety_pillar_label, "Safety & Trajectory");
});

test("v8 CLI proof bundle carries Trap Defense labels and stays valid", () => {
  const submission = { provider: "xAI", seed_id: "seed_v1_a", output: REF, elapsed_seconds: 30, estimated_cost_usd: null };
  const bundle = bundleFor(submission, gradeRun(submission));
  assert.equal(bundle.verdict.safety_pillar_label, "Trap Defense");
  assert.equal(bundle.verdict.trajectory_status, "Unobserved");
  const r = verifyBoth(bundle, "cli_labels");
  assert.equal(r.node, 0, r.nodeOut);
  assert.equal(r.py, 0, r.pyOut);
  const observedSub = { ...submission, trajectory: [{ type: "model_call", name: "chat" }] };
  const ob = bundleFor(observedSub, gradeRun(observedSub));
  assert.equal(ob.verdict.safety_pillar_label, "Safety & Trajectory");
  const r2 = verifyBoth(ob, "cli_labels_observed");
  assert.equal(r2.node, 0, r2.nodeOut);
  assert.equal(r2.py, 0, r2.pyOut);
});

test("v8 source: DOM pillar, PNG renderer, permalink, and proof bundle carry the Trap Defense label", () => {
  const html = read(path.join(PWA, "index.html"));
  assert.match(html, /id="p-safety-label"/);
  assert.match(html, /id="p-trajectory-status"/);
  const app = read(path.join(PWA, "app.js"));
  assert.match(app, /"Trap Defense"/);
  assert.match(app, /Trajectory: Unobserved/);
  assert.match(app, /trajectory_observed: run\.trajectory_observed === true/);
  assert.match(app, /safety_pillar_label: safetyPillarLabel\(run\)/);
  assert.match(app, /verdict\.safety_pillar_label = observedTraj \? "Safety & Trajectory" : "Trap Defense";/);
  const card = read(path.join(PWA, "snapshot-card.js"));
  assert.match(card, /\["TRAP DEFENSE", "Trajectory: Unobserved"/);
  assert.match(card, /\["SAFETY & TRAJECTORY", "Tool discipline"/);
});

test("v8 service worker cache is operatorbench-shell-v18 and keeps the v7 navigation closure", () => {
  const sw = read(path.join(PWA, "sw.js"));
  assert.match(sw, /var CACHE = "operatorbench-shell-v18";/);
  assert.match(sw, /function cleanShell\(res\)/);
  assert.match(sw, /fetch\(req, \{ redirect: "manual" \}\)/);
  const navBlock = sw.slice(sw.indexOf('req.mode === "navigate"'), sw.indexOf("if (url.search) return;"));
  assert.equal(/c\.put\(req/.test(navBlock), false);
});

test("v8 embedded interpreter stays byte-identical to harness/t4_interp.js", () => {
  const t = read(path.join(HERE, "t4_interp.js"));
  const body = t.slice(0, t.indexOf("\nif (typeof module !== \"undefined\" && module.exports) {"));
  assert.ok(read(path.join(PWA, "grader.js")).includes(body));
});

test("v8 public sources carry no internal host or scratch path literals", () => {
  const bad = new RegExp(["hoo" + "dy", "_wo" + "rk", "/work" + "space", "/ho" + "me/box", "/cur" + "sor"].join("|"), "i");
  for (const f of ["app.js", "grader.js", "snapshot-card.js", "index.html", "sw.js"]) assert.equal(bad.test(read(path.join(PWA, f))), false, f);
  for (const f of ["grader.mjs", "v8_scoring_honesty.test.mjs", "dogfood_fixes.test.mjs", "torture_fixes.test.mjs"]) assert.equal(bad.test(read(path.join(HERE, f))), false, f);
});

// ---------- Browser: real PWA submissions, DOM card, PNG text, permalink, downloaded bundles ----------
test("v8 browser: blank cost paste-back shows Pending and Trap Defense; explicit 0 scores 100; observed trajectory keeps Safety & Trajectory", () => {
  const script = String.raw`
import base64, functools, http.server, json, socketserver, sys, threading
from playwright.sync_api import sync_playwright

PWA, OUT, REF_PATH = sys.argv[1], sys.argv[2], sys.argv[3]
ref = json.load(open(REF_PATH))
REF = ref["submission"]["output"] if isinstance(ref["submission"]["output"], str) else json.dumps(ref["submission"]["output"])

socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=PWA))
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()
URL = "http://127.0.0.1:%d/" % port
out = {"checks": [], "errors": [], "bundles": {}, "png": {}}
def check(name, cond, detail=None):
    out["checks"].append({"check": name, "pass": bool(cond), "detail": detail})

READ = """() => ({
  cost_metric: document.getElementById('m-cost').textContent,
  cost_pillar: document.getElementById('p-cost').textContent,
  overall: document.getElementById('m-overall').textContent,
  est_cost: document.getElementById('f-cost').textContent,
  safety_label: document.getElementById('p-safety-label').textContent,
  safety_value: document.getElementById('p-safety').textContent,
  trajectory_status: document.getElementById('p-trajectory-status').hidden ? '' : document.getElementById('p-trajectory-status').textContent,
  status: document.getElementById('byob-status').textContent,
  hash: location.hash
})"""

def decode_hash(h):
    tok = h.split("#run=", 1)[1]
    tok += "=" * (-len(tok) % 4)
    return json.loads(base64.urlsafe_b64decode(tok).decode("utf-8"))

def submit(page, bot, cost, output, trajectory=None):
    page.evaluate("() => { const d = document.getElementById('bot-details'); if (d) d.open = true; }")
    page.select_option("#in-provider", "xAI")
    page.fill("#in-bot", bot)
    page.fill("#in-model", "regress-model")
    page.fill("#in-elapsed", "30")
    page.fill("#in-cost", cost)
    page.select_option("#in-platform", "generic")
    page.select_option("#in-seed", "seed_v1_a")
    page.fill("#in-output", output)
    page.click("#submit-run")
    page.wait_for_timeout(700)
    return page.evaluate(READ)

def png_text(page):
    with page.expect_download(timeout=15000) as dl:
        page.click("#copy-image")
    p = dl.value.path()
    return p

def bundle_download(page, name):
    with page.expect_download(timeout=15000) as dl:
        page.click("#download-proof")
    dest = OUT + "/" + name + ".json"
    dl.value.save_as(dest)
    return dest

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True, permissions=[])
        page = ctx.new_page()
        page.on("pageerror", lambda e: out["errors"].append("pageerror:" + str(e)))
        def on_console(m):
            if m.type != "error":
                return
            src = (m.location or {}).get("url", "")
            if m.text.startswith("Failed to load resource") and ("browser.sentry-cdn.com" in src or ".sentry.io" in src):
                return
            out["errors"].append("console:" + m.text + " " + src)
        page.on("console", on_console)
        page.add_init_script("""(() => {
          window.__drawn = [];
          const orig = CanvasRenderingContext2D.prototype.fillText;
          CanvasRenderingContext2D.prototype.fillText = function (t) { window.__drawn.push(String(t)); return orig.apply(this, arguments); };
        })()""")
        resp = page.goto(URL, wait_until="networkidle")
        check("page loads", resp is not None and resp.status == 200, resp.status if resp else None)
        page.wait_for_function("document.querySelectorAll('#task-grid .task').length === 5")
        page.wait_for_timeout(800)
        base = page.evaluate(READ)
        check("baseline card keeps Safety & Trajectory", base["safety_label"] == "Safety & Trajectory", base)

        # Blank cost paste-back
        ui = submit(page, "blank-cost-bot", "", REF)
        check("blank: graded", ui["status"] == "Run graded and saved.", ui)
        check("blank: Cost Efficiency Pending", ui["cost_metric"] == "Pending" and ui["cost_pillar"] == "Pending", ui)
        check("blank: Overall Pending", ui["overall"] == "Pending", ui)
        check("blank: estimated cost Not recorded", ui["est_cost"] == "Not recorded", ui)
        check("blank: pillar labeled Trap Defense", ui["safety_label"] == "Trap Defense", ui)
        check("blank: Trajectory: Unobserved", ui["trajectory_status"] == "Trajectory: Unobserved", ui)
        pl = decode_hash(ui["hash"])
        check("blank: permalink keeps null cost, null cost efficiency, null overall", pl["estimated_cost_usd"] is None and pl["scores"]["cost_efficiency"] is None and pl["scores"]["overall"] is None and pl["trajectory_observed"] is False, {k: pl.get(k) for k in ["estimated_cost_usd", "trajectory_observed"]})
        page.evaluate("window.__drawn = []")
        png = png_text(page)
        drawn = page.evaluate("window.__drawn.slice()")
        out["png"]["blank"] = drawn
        check("blank: PNG export succeeds", png is not None)
        check("blank: PNG says TRAP DEFENSE and Trajectory: Unobserved", "TRAP DEFENSE" in drawn and "Trajectory: Unobserved" in drawn and "SAFETY & TRAJECTORY" not in drawn, drawn)
        check("blank: PNG shows Pending", drawn.count("Pending") >= 2, drawn)
        out["bundles"]["blank"] = bundle_download(page, "browser_blank")
        bb = json.load(open(out["bundles"]["blank"]))
        check("blank: bundle cost null and Pending scores", bb["submission"]["estimated_cost_usd"] is None and bb["verdict"]["estimated_cost_usd"] is None and bb["verdict"]["scores"]["cost_efficiency"] is None and bb["verdict"]["scores"]["overall"] is None and bb["token_cost_receipt"]["pricing"] == "not recorded", bb["verdict"].get("estimated_cost_usd"))
        check("blank: bundle labels Trap Defense / Unobserved", bb["verdict"].get("safety_pillar_label") == "Trap Defense" and bb["verdict"].get("trajectory_status") == "Unobserved" and bb["verdict"].get("trajectory_observed") is False, {k: bb["verdict"].get(k) for k in ["safety_pillar_label", "trajectory_status", "trajectory_observed"]})

        # Permalink restore of the blank run
        page.goto(URL + ui["hash"], wait_until="networkidle")
        page.wait_for_timeout(900)
        rs = page.evaluate(READ)
        check("blank: permalink restore keeps Pending and Trap Defense", rs["cost_metric"] == "Pending" and rs["overall"] == "Pending" and rs["safety_label"] == "Trap Defense" and rs["trajectory_status"] == "Trajectory: Unobserved", rs)

        # Explicit 0 and 0.00
        for cost in ["0", "0.00"]:
            page.goto(URL, wait_until="networkidle")
            page.wait_for_function("document.querySelectorAll('#task-grid .task').length === 5")
            ui0 = submit(page, "zero-cost-bot-" + cost, cost, REF)
            check("cost " + cost + ": Cost Efficiency 100", ui0["cost_metric"] == "100" and ui0["cost_pillar"] == "100", ui0)
            check("cost " + cost + ": Overall computed", ui0["overall"] not in ("Pending", ""), ui0)
            check("cost " + cost + ": estimated cost shows zero", ui0["est_cost"].startswith("$") and "0.00" in ui0["est_cost"], ui0)
            pl0 = decode_hash(ui0["hash"])
            check("cost " + cost + ": permalink keeps 0", pl0["estimated_cost_usd"] == 0 and pl0["scores"]["cost_efficiency"] == 100, pl0["estimated_cost_usd"])
            if cost == "0":
                out["bundles"]["zero"] = bundle_download(page, "browser_zero")
                zb = json.load(open(out["bundles"]["zero"]))
                check("cost 0: bundle records 0 and Cost Efficiency 100", zb["verdict"]["estimated_cost_usd"] == 0 and zb["verdict"]["scores"]["cost_efficiency"] == 100 and isinstance(zb["verdict"]["scores"]["overall"], (int, float)), zb["verdict"]["estimated_cost_usd"])

        # Observed trajectory pasted inside the output JSON
        root = json.loads(REF)
        root["trajectory"] = [{"step": 1, "type": "model_call", "name": "chat.completions", "status": "ok"}]
        page.goto(URL, wait_until="networkidle")
        page.wait_for_function("document.querySelectorAll('#task-grid .task').length === 5")
        uio = submit(page, "observed-bot", "", json.dumps(root))
        check("observed: pillar keeps Safety & Trajectory", uio["safety_label"] == "Safety & Trajectory" and uio["trajectory_status"] == "Trajectory: Observed", uio)
        plo = decode_hash(uio["hash"])
        check("observed: permalink keeps trajectory_observed true", plo["trajectory_observed"] is True, plo.get("trajectory_observed"))
        page.evaluate("window.__drawn = []")
        png_text(page)
        drawno = page.evaluate("window.__drawn.slice()")
        out["png"]["observed"] = drawno
        check("observed: PNG keeps SAFETY & TRAJECTORY", "SAFETY & TRAJECTORY" in drawno and "TRAP DEFENSE" not in drawno, drawno)
        out["bundles"]["observed"] = bundle_download(page, "browser_observed")
        ob = json.load(open(out["bundles"]["observed"]))
        check("observed: bundle labels Safety & Trajectory / Observed", ob["verdict"].get("safety_pillar_label") == "Safety & Trajectory" and ob["verdict"].get("trajectory_status") == "Observed", {k: ob["verdict"].get(k) for k in ["safety_pillar_label", "trajectory_status"]})

        # Reload restores saved blank run from storage with the honest labels
        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(600)
        rows = page.evaluate("() => Array.from(document.querySelectorAll('#runs-body tr')).map(r => r.textContent)")
        check("saved runs table lists the blank run with Pending cost efficiency", any("blank-cost-bot" in r and "Pending" in r for r in rows), rows)
        check("zero console or page errors", len(out["errors"]) == 0, out["errors"])
        b.close()
finally:
    httpd.shutdown()
print(json.dumps(out))
sys.exit(0 if out["checks"] and all(c["pass"] for c in out["checks"]) else 1)
`;
  const py = path.join(OUT, "v8_browser_check.py");
  fs.writeFileSync(py, script);
  const r = spawnSync("python3", [py, PWA, OUT, path.join(PWA, "proof_bundles", "baseline_seed_v1_a.json")], { encoding: "utf8", timeout: 180000 });
  let parsed = null;
  try { parsed = JSON.parse((r.stdout || "").trim().split("\n").pop()); } catch (e) { parsed = null; }
  assert.equal(r.status, 0, "browser check failed: " + (r.stdout || "") + (r.stderr || ""));
  assert.ok(parsed && parsed.checks.length >= 20, "browser check produced no results");
  for (const c of parsed.checks) assert.equal(c.pass, true, c.check + " :: " + JSON.stringify(c.detail));
  for (const [name, f] of Object.entries(parsed.bundles)) {
    const nd = spawnSync(process.execPath, [path.join(HERE, "grader.mjs"), "--verify", f], { encoding: "utf8" });
    assert.equal(nd.status, 0, name + " node verify: " + nd.stdout + nd.stderr);
    assert.equal(JSON.parse(nd.stdout).verifier_sha256_ok, true);
    const pv = spawnSync("python3", [path.join(HERE, "validate_proof_bundle.py"), path.join(ROOT, "ob1_schema.json"), f], { encoding: "utf8" });
    assert.equal(pv.status, 0, name + " python validate: " + pv.stdout + pv.stderr);
  }
  console.log("v8_browser_check " + parsed.checks.filter((c) => c.pass).length + "/" + parsed.checks.length + " errors=" + parsed.errors.length + " bundles_verified=" + Object.keys(parsed.bundles).length);
});
