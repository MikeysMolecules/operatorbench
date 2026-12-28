// OperatorBench v10: meta auto-detect, code fence stripping, sanitization, linear parsing,
// collapsed optional details, leaderboard sorting and live rank, receipt card rank stamp.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const PWA = path.join(ROOT, "pwa");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "ob-v10-"));
after(() => { fs.rmSync(OUT, { recursive: true, force: true }); });
const read = (p) => fs.readFileSync(p, "utf8");

test("v10 prompt asks the bot for a meta object and says never invent values", () => {
  const pack = read(path.join(PWA, "data", "prompt_pack_v1.md"));
  assert.ok(pack.includes('"meta": {"bot_name": "...", "provider": "...", "model_version": "...", "elapsed_seconds": null, "estimated_cost_usd": null}'));
  assert.match(pack, /Never invent values/);
});

test("v10 BYOB form is one paste box plus Grade button, with collapsed optional details", () => {
  const html = read(path.join(PWA, "index.html"));
  assert.match(html, /<details class="field-wide bot-details" id="bot-details">/);
  assert.doesNotMatch(html, /<details[^>]*\sid="bot-details"[^>]*\sopen/);
  assert.match(html, /<summary id="bot-details-summary">Edit bot details \(optional\)<\/summary>/);
  const details = html.slice(html.indexOf('id="bot-details"'), html.indexOf("</details>"));
  for (const id of ["in-bot", "in-provider", "in-model", "in-elapsed", "in-cost", "in-platform", "in-seed"]) assert.ok(details.includes('id="' + id + '"'), id);
  assert.ok(html.indexOf('id="in-output"') < html.indexOf('id="bot-details"'));
  assert.match(html, /id="submit-run">Grade My Bot</);
  assert.match(html, /id="snap-rank"/);
  assert.equal(/<hr[\s>]/i.test(html), false);
  assert.match(html, /<h1 id="hero-title" class="hero-name">OperatorBench<\/h1>/);
  assert.match(html, /A real-world agent &amp; bot benchmark/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /sentry-cdn\.com\/11\.29\.0\/bundle\.replay\.min\.js" integrity="sha384-/);
  assert.match(html, /https:\/\/intergalacticunlimited\.com\/studio\//);
});

test("v10 app builds DOM without innerHTML and parses without backtracking regexes", () => {
  const app = read(path.join(PWA, "app.js"));
  assert.equal(/\.innerHTML|insertAdjacentHTML|document\.write/.test(app), false);
  assert.match(app, /Self-reported by bot/);
  assert.match(app, /Rank #" \+ info\.rank \+ " of " \+ info\.total \+ " tested"/);
  assert.match(read(path.join(PWA, "snapshot-card.js")), /run\.rank_label/);
  assert.match(read(path.join(PWA, "sw.js")), /var CACHE = "operatorbench-shell-v19";/);
});

test("v10 leaderboard data holds only verified rows with proof bundle references", () => {
  const lb = JSON.parse(read(path.join(PWA, "data", "leaderboard_v10.json")));
  assert.equal(lb.label, "Verified API Run \u00b7 Dec 28, 2026");
  assert.ok(Array.isArray(lb.rows) && lb.rows.length >= 5 && lb.rows.length <= 6, "rows " + (lb.rows || []).length);
  const vendors = new Set(lb.rows.map((r) => r.vendor));
  assert.ok(vendors.size >= 5, "vendors " + [...vendors].join(","));
  for (const r of lb.rows) {
    assert.equal(r.seed_id, "seed_v1_a");
    assert.equal(typeof r.elapsed_seconds, "number");
    assert.ok(r.scores && typeof r.scores.accuracy === "number");
    assert.equal(r.verification_status, "Verified Open-Bot Baseline");
  }
  const txt = read(path.join(PWA, "data", "leaderboard_v10.json"));
  assert.equal(new RegExp(["ne"+"on","hoo"+"dy","work"+"space","api[_-]?key"].join("|"), "i").test(txt), false);
});

test("v10 browser: fenced meta paste auto-detects, ranks, highlights, and stamps the receipt PNG", () => {
  const script = String.raw`
import functools, http.server, json, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

PWA, OUT, REF_PATH = sys.argv[1], sys.argv[2], sys.argv[3]
ref = json.load(open(REF_PATH))
raw = ref["submission"]["output"] if isinstance(ref["submission"]["output"], str) else json.dumps(ref["submission"]["output"])
obj = json.loads(raw[raw.find("{"):raw.rfind("}") + 1])
F = chr(96) * 3

socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=PWA))
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()
URL = "http://127.0.0.1:%d/" % port
out = {"checks": [], "errors": []}
def check(name, cond, detail=None):
    out["checks"].append({"check": name, "pass": bool(cond), "detail": detail})

def with_meta(meta):
    o = dict(obj)
    if meta is not None:
        o["meta"] = meta
    return o

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        page = b.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        page.on("pageerror", lambda e: out["errors"].append(str(e)))
        page.on("console", lambda m: out["errors"].append(m.text) if m.type == "error" and "sentry" not in m.text.lower() and "ERR_INTERNET_DISCONNECTED" not in m.text else None)
        page.goto(URL, wait_until="networkidle")
        page.wait_for_function("document.querySelectorAll('#runs-body tr').length >= 5")

        check("details collapsed by default", page.evaluate("() => document.getElementById('bot-details').open") is False)
        check("manual fields hidden while collapsed", page.evaluate("() => document.getElementById('in-bot').checkVisibility() === false"))
        base_rows = page.evaluate("() => Array.from(document.querySelectorAll('#runs-body tr')).map(r => ({rank: r.children[0].textContent, text: r.textContent, verified: r.getAttribute('data-verified')}))")
        verified = [r for r in base_rows if r["verified"] == "true"]
        check("leaderboard lists verified API runs", len(verified) >= 5 and all(("Verified API Run" in r["text"] and "Dec 28, 2026" in r["text"]) or "API Run \u00b7 Cost Pending" in r["text"] for r in verified) and any("API Run \u00b7 Cost Pending" in r["text"] and "Qwen" in r["text"] for r in verified), base_rows)
        ranks = [r["rank"] for r in base_rows]
        check("ranks start at #1 and increase", ranks[0] == "#1" and ranks == ["#%d" % (i + 1) for i in range(len(ranks))], ranks)

        meta = {"bot_name": "Test Bot <b>x</b>", "provider": "Anthropic", "model_version": "claude-test-1", "elapsed_seconds": 12.5, "estimated_cost_usd": None}
        paste = "Here is my answer:\n\n" + F + "json\n" + json.dumps(with_meta(meta), indent=2) + "\n" + F + "\n\nDone!"
        page.fill("#in-output", paste)
        page.wait_for_timeout(200)
        vals = page.evaluate("() => ({bot: document.getElementById('in-bot').value, provider: document.getElementById('in-provider').value, model: document.getElementById('in-model').value, elapsed: document.getElementById('in-elapsed').value, cost: document.getElementById('in-cost').value, status: document.getElementById('autodetect-status').textContent})")
        check("meta auto-populates bot, provider, model, elapsed", vals["bot"] == "Test Bot <b>x</b>" and vals["provider"] == "Anthropic" and vals["model"] == "claude-test-1" and vals["elapsed"] == "12.5", vals)
        check("null cost stays blank (not zero)", vals["cost"] == "", vals)
        check("detect status says self-reported", "Self-reported by bot" in vals["status"] or "self-reported by bot" in vals["status"], vals)

        page.click("#submit-run")
        page.wait_for_timeout(900)
        res = page.evaluate("""() => ({
          status: document.getElementById('byob-status').textContent,
          bot: document.getElementById('snap-bot').textContent,
          botHtml: document.getElementById('snap-bot').innerHTML,
          rank: document.getElementById('snap-rank').hidden ? '' : document.getElementById('snap-rank').textContent,
          identity: document.getElementById('snap-identity').hidden ? '' : document.getElementById('snap-identity').textContent,
          cost: document.getElementById('f-cost').textContent,
          costMetric: document.getElementById('m-cost').textContent,
          safety: document.getElementById('p-safety-label').textContent,
          traj: document.getElementById('p-trajectory-status').textContent,
          accuracy: document.getElementById('m-accuracy').textContent,
          rows: Array.from(document.querySelectorAll('#runs-body tr')).map(r => ({rank: r.children[0].textContent, you: r.classList.contains('is-you'), text: r.textContent}))
        })""")
        check("graded with only the paste", res["status"] == "Run graded and saved.", res)
        check("bot name rendered as text, XSS inert", res["bot"] == "Test Bot <b>x</b>" and "<b>" not in res["botHtml"], res)
        n = len(res["rows"])
        you = [r for r in res["rows"] if r["you"]]
        check("user row highlighted exactly once", len(you) == 1 and "Your bot" in you[0]["text"], res["rows"])
        check("rank stamp on snapshot card", res["rank"] == "Rank #%s of %d tested" % (you[0]["rank"][1:] if you else "?", n), res)
        check("identity labeled self-reported", res["identity"] == "Self-reported by bot", res)
        check("null cost shows Not recorded and Pending", res["cost"] == "Not recorded" and res["costMetric"] == "Pending", res)
        check("BYOB keeps Trap Defense and Trajectory Unobserved", res["safety"] == "Trap Defense" and "Trajectory: Unobserved" in res["traj"], res)
        check("fenced paste graded (accuracy 100)", res["accuracy"] == "100", res)

        page.evaluate("window.__drawn = []")
        page.evaluate("""() => { const orig = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__drawn.push(String(t)); return orig.apply(this, arguments); }; }""")
        page.evaluate("() => { window.__operatorbenchLastPng = null; }")
        page.click("#copy-image")
        page.wait_for_function("window.__operatorbenchLastPng !== null && window.__operatorbenchLastPng !== undefined", timeout=15000)
        png = OUT + "/v10_receipt.png"
        data = page.evaluate("async () => Array.from(new Uint8Array(await window.__operatorbenchLastPng.arrayBuffer()))")
        open(png, "wb").write(bytes(data))
        drawn = page.evaluate("window.__drawn.slice()")
        check("receipt PNG stamped with rank", res["rank"] in drawn, drawn)
        from struct import unpack
        data = open(png, "rb").read(24)
        w, h = unpack(">II", data[16:24])
        check("receipt PNG is 1200x630", (w, h) == (1200, 630), (w, h))

        # Override: user opens details and edits bot name; later paste must not overwrite it.
        page.evaluate("() => { document.getElementById('bot-details').open = true; }")
        page.fill("#in-bot", "Manual Name")
        meta2 = {"bot_name": "Other Bot", "provider": "OpenAI", "model_version": "m2", "elapsed_seconds": -4, "estimated_cost_usd": "abc"}
        page.fill("#in-output", F + "json\n" + json.dumps(with_meta(meta2)) + "\n" + F)
        page.wait_for_timeout(200)
        ov = page.evaluate("() => ({bot: document.getElementById('in-bot').value, provider: document.getElementById('in-provider').value, elapsed: document.getElementById('in-elapsed').value, cost: document.getElementById('in-cost').value})")
        check("manual override respected", ov["bot"] == "Manual Name", ov)
        check("untouched provider updates from new meta", ov["provider"] == "OpenAI", ov)
        check("negative elapsed and non-numeric cost ignored", ov["elapsed"] == "" and ov["cost"] == "", ov)

        # Length caps and control chars
        meta3 = {"bot_name": "A" * 300 + "\u0000\u202e", "provider": {"x": 1}, "model_version": ["a"], "elapsed_seconds": 1e12, "estimated_cost_usd": True}
        page.evaluate("() => { localStorage.clear(); }")
        page.goto(URL, wait_until="networkidle")
        page.fill("#in-output", json.dumps(with_meta(meta3)))
        page.wait_for_timeout(200)
        cap = page.evaluate("() => ({bot: document.getElementById('in-bot').value, provider: document.getElementById('in-provider').value, model: document.getElementById('in-model').value, elapsed: document.getElementById('in-elapsed').value, cost: document.getElementById('in-cost').value})")
        check("string capped at 80 chars", len(cap["bot"]) <= 80 and len(cap["bot"]) > 0, cap)
        check("non-string provider/model ignored", cap["provider"] == "" and cap["model"] == "", cap)
        check("huge elapsed and boolean cost ignored", cap["elapsed"] == "" and cap["cost"] == "", cap)

        # No meta: grade with defaults, identity not self-reported
        page.fill("#in-output", "prose before " + json.dumps(with_meta(None)) + " prose after")
        page.click("#submit-run")
        page.wait_for_timeout(800)
        nm = page.evaluate("() => ({status: document.getElementById('byob-status').textContent, bot: document.getElementById('snap-bot').textContent, identity: document.getElementById('snap-identity').hidden, acc: document.getElementById('m-accuracy').textContent})")
        check("paste without meta still grades with defaults", nm["status"] == "Run graded and saved." and nm["bot"] == "Your bot" and nm["acc"] == "100", nm)
        check("no self-reported label without meta", nm["identity"] is True, nm)

        # Hostile linear-time inputs
        hostile = ["<" * 190000, F + "json\n" + "<" * 150000, "{" + "\"" * 100000, F * 60000, ("prose " * 30000)]
        times = []
        inner_times = []
        for h in hostile:
            t0 = time.perf_counter()
            page.evaluate("(v) => { const t = document.getElementById('in-output'); t.value = v; t.dispatchEvent(new Event('input')); }", h)
            times.append(round((time.perf_counter() - t0) * 1000, 1))
            inner_times.append(round(page.evaluate("() => { const t0 = performance.now(); document.getElementById('in-output').dispatchEvent(new Event('input')); return performance.now() - t0; }"), 1))
        out["hostile_inner_ms"] = inner_times
        out["hostile_ms"] = times
        check("hostile inputs parse in linear time (< 1500 ms each)", all(t < 1500 for t in times), times)
        check("zero page errors", len(out["errors"]) == 0, out["errors"])
        b.close()
finally:
    httpd.shutdown()
print(json.dumps(out))
sys.exit(0 if out["checks"] and all(c["pass"] for c in out["checks"]) else 1)
`;
  const py = path.join(OUT, "v10_browser_check.py");
  fs.writeFileSync(py, script);
  const r = spawnSync("python3", [py, PWA, OUT, path.join(PWA, "proof_bundles", "baseline_seed_v1_a.json")], { encoding: "utf8", timeout: 180000 });
  let parsed = null;
  try { parsed = JSON.parse((r.stdout || "").trim().split("\n").pop()); } catch (e) { parsed = null; }
  assert.ok(parsed, "no results: " + (r.stdout || "") + (r.stderr || ""));
  const failed = parsed.checks.filter((c) => !c.pass);
  assert.equal(failed.length, 0, JSON.stringify(failed) + " hostile_ms=" + JSON.stringify(parsed.hostile_ms) + " inner=" + JSON.stringify(parsed.hostile_inner_ms));
  assert.equal(r.status, 0);
  console.log("v10_browser_check " + parsed.checks.filter((c) => c.pass).length + "/" + parsed.checks.length + " hostile_ms=" + JSON.stringify(parsed.hostile_ms) + " inner=" + JSON.stringify(parsed.hostile_inner_ms));
});
