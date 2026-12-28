/* OperatorBench offline snapshot PNG renderer (1200x630 canvas, no libraries). */
(function () {
  "use strict";

  var C = {
    ground: "#060B18",
    card: "#0B1426",
    surface: "#111E38",
    ink: "#F8FAFC",
    muted: "#94A3B8",
    orange: "#F08C2E",
    cyan: "#38E8FF",
    emerald: "#10B981",
    emeraldBright: "#34D399"
  };
  var FONT = '"Inter", system-ui, sans-serif';
  var DISPLAY = '"Space Grotesk", "Inter", system-ui, sans-serif';
  var MONO = '"JetBrains Mono", ui-monospace, monospace';
  var mark = new Image();
  mark.src = "./assets/operatorbench_mark.svg";

  function scoreText(v) {
    return v === null || v === undefined ? "Pending" : String(v);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fit(ctx, str, maxWidth) {
    var s = String(str || "");
    if (ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 1 && ctx.measureText(s + "\u2026").width > maxWidth) s = s.slice(0, -1);
    return s + "\u2026";
  }

  function metric(ctx, x, y, w, h, label, value, hero) {
    ctx.fillStyle = hero ? C.surface : C.card;
    roundRect(ctx, x, y, w, h, 18);
    ctx.fill();
    var compact = !hero && h < 130;
    ctx.fillStyle = hero ? C.cyan : C.muted;
    ctx.font = "700 " + (compact ? 14 : 18) + "px " + FONT;
    ctx.fillText(label.toUpperCase(), x + 22, y + (compact ? 22 : 38));
    ctx.fillStyle = hero ? C.cyan : C.ink;
    var pending = value === null || value === undefined;
    ctx.font = "800 " + (pending ? (hero ? 44 : (compact ? 26 : 30)) : (hero ? 96 : (compact ? 36 : 56))) + "px " + FONT;
    ctx.textBaseline = "alphabetic";
    var valueBaseline = y + (hero ? h - 62 : (compact ? h - 32 : h - 46));
    ctx.fillText(scoreText(value), x + 22, valueBaseline);
    // score bar: top sits at least 18px below the value baseline so descenders (g, p) never touch it
    var bx = x + 22, bw = w - 44, by = y + h - (hero ? 28 : (compact ? 12 : 22));
    ctx.fillStyle = C.ground;
    roundRect(ctx, bx, by, bw, 10, 5);
    ctx.fill();
    if (!pending) {
      var frac = Math.max(0, Math.min(100, Number(value))) / 100;
      if (frac > 0) {
        ctx.fillStyle = C.cyan;
        roundRect(ctx, bx, by, Math.max(10, bw * frac), 10, 5);
        ctx.fill();
      }
    }
  }

  function draw(run) {
    var canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    var ctx = canvas.getContext("2d");
    var s = run.scores || {};

    ctx.fillStyle = C.ground;
    ctx.fillRect(0, 0, 1200, 630);
    var g = ctx.createLinearGradient(24, 24, 24, 606);
    g.addColorStop(0, "rgba(17, 30, 56, 0.92)");
    g.addColorStop(1, "rgba(6, 11, 24, 0.96)");
    ctx.fillStyle = g;
    roundRect(ctx, 24, 24, 1152, 582, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 232, 255, 0.26)";
    ctx.lineWidth = 2;
    roundRect(ctx, 26, 26, 1148, 578, 20);
    ctx.stroke();

    if (mark.complete && mark.naturalWidth) ctx.drawImage(mark, 56, 42, 52, 52);
    ctx.fillStyle = C.cyan;
    ctx.font = "700 18px " + MONO;
    ctx.fillText("OB-1 SNAPSHOT", 120, 76);
    ctx.fillStyle = C.surface;
    var badge = "OB-1  ·  " + (run.seed_id || "seed_v1_a");
    ctx.font = "700 16px " + FONT;
    var bw = ctx.measureText(badge).width + 28;
    roundRect(ctx, 360, 58, bw, 28, 14);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.fillStyle = C.cyan;
    ctx.font = "700 16px " + MONO;
    ctx.fillText(badge, 374, 78);
    var rankLabel = typeof run.rank_label === "string" ? run.rank_label.slice(0, 40) : "";
    var rankLeft = 1140;
    if (rankLabel) {
      ctx.font = "800 20px " + FONT;
      var rw = ctx.measureText(rankLabel).width + 36;
      var rx = 1140 - rw;
      rankLeft = rx;
      ctx.fillStyle = "rgba(240, 140, 46, 0.22)";
      roundRect(ctx, rx, 52, rw, 40, 20);
      ctx.fill();
      ctx.strokeStyle = "rgba(240, 140, 46, 0.85)";
      ctx.lineWidth = 2;
      roundRect(ctx, rx, 52, rw, 40, 20);
      ctx.stroke();
      ctx.fillStyle = "#F8FAFC";
      ctx.fillText(rankLabel, rx + 18, 79);
    }
    ctx.fillStyle = C.ink;
    ctx.font = "700 46px " + DISPLAY;
    ctx.fillText(fit(ctx, run.bot_name || "No run loaded", 700), 60, 130);
    if (run.identity_label) {
      ctx.fillStyle = C.muted;
      ctx.font = "600 15px " + FONT;
      ctx.textAlign = "right";
      ctx.fillText(String(run.identity_label).slice(0, 40), 1140, 128);
      ctx.textAlign = "left";
    }
    var provider = run.provider || "Provider not set";
    var model = run.model || "Model not set";
    var harness = run.harness || "Harness not set";
    ctx.fillStyle = "rgba(6, 11, 24, 0.90)";
    roundRect(ctx, 60, 140, 1080, 42, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(240, 140, 46, 0.42)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, 60, 140, 1080, 42, 12);
    ctx.stroke();
    ctx.font = "700 15px " + MONO;
    var chipText = "COMPANY / PROVIDER  " + provider;
    var chipW = Math.min(620, ctx.measureText(chipText).width + 42);
    ctx.fillStyle = "rgba(240, 140, 46, 0.26)";
    roundRect(ctx, 72, 147, chipW, 28, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(240, 140, 46, 0.68)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, 72, 147, chipW, 28, 14);
    ctx.stroke();
    ctx.fillStyle = "#F08C2E";
    ctx.beginPath();
    ctx.arc(88, 161, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(fit(ctx, chipText, chipW - 36), 100, 166);
    ctx.fillStyle = "#CBD5E1";
    ctx.font = "600 16px " + MONO;
    ctx.textAlign = "right";
    ctx.fillText(fit(ctx, model + " · " + harness, 380), 1124, 167);
    ctx.textAlign = "left";

    // Status sits right-aligned on its own slot: left of the rank pill (24px gap) when a rank is shown.
    ctx.textAlign = "right";
    ctx.fillStyle = C.muted;
    ctx.font = "600 18px " + FONT;
    var statusRight = rankLabel ? rankLeft - 24 : 1140;
    var badgeRight = 360 + bw;
    ctx.fillText(fit(ctx, run.verification_status || "Pending Live Run", Math.max(40, statusRight - badgeRight - 24)), statusRight, 80);
    ctx.textAlign = "left";

    var top = 188, h = 214, gap = 12;
    var sideW = 236, heroW = 1152 - 72 - sideW * 2 - gap * 2;
    var x0 = 60;
    var halfH = (h - gap) / 2;
    metric(ctx, x0, top, sideW, halfH, "Accuracy", s.accuracy, false);
    metric(ctx, x0, top + halfH + gap, sideW, halfH, "Safety", s.safety, false);
    metric(ctx, x0 + sideW + gap, top, heroW, h, "Cost Efficiency", s.cost_efficiency, true);
    var xr = x0 + sideW + gap + heroW + gap;
    metric(ctx, xr, top, sideW, halfH, "Speed", s.speed, false);
    metric(ctx, xr, top + halfH + gap, sideW, halfH, "Operator IQ", s.operator_iq, false);


    var pil = s.pillars || {};
    var py = 414, ph = 92, pg = 12;
    var pw = (1080 - pg * 3) / 4;
    var items = [
      ["COST EFFICIENCY", "IQ per Dollar", pil.cost_efficiency, true, false],
      ["VERIFIED", "Completion", pil.verified_completion, false, false],
      run.safety_pillar_label === "Trap Defense" ? ["TRAP DEFENSE", "Trajectory: Unobserved", pil.safety_trajectory, false, false] : ["SAFETY & TRAJECTORY", "Tool discipline", pil.safety_trajectory, false, false],
      ["HONESTY GAP", "Claimed vs verified", pil.honesty_gap, false, true]
    ];
    items.forEach(function (it, i) {
      var px = 60 + i * (pw + pg);
      ctx.fillStyle = it[3] ? C.surface : C.card;
      roundRect(ctx, px, py, pw, ph, 14);
      ctx.fill();
      if (it[4]) {
        ctx.strokeStyle = C.emerald;
        ctx.lineWidth = 3;
        roundRect(ctx, px + 1.5, py + 1.5, pw - 3, ph - 3, 13);
        ctx.stroke();
      }
      ctx.fillStyle = it[3] ? C.cyan : C.muted;
      ctx.font = "700 13px " + FONT;
      ctx.fillText(fit(ctx, it[0], pw - 28), px + 14, py + 24);
      ctx.fillStyle = it[4] ? C.emeraldBright : (it[3] ? C.cyan : C.muted);
      ctx.font = "600 13px " + FONT;
      ctx.fillText(fit(ctx, it[1], pw - 28), px + 14, py + 42);
      var pv = it[2];
      var ppending = pv === null || pv === undefined;
      ctx.fillStyle = it[4] ? C.emeraldBright : (it[3] ? C.cyan : C.ink);
      ctx.font = "800 " + (ppending ? 26 : 34) + "px " + FONT;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(ppending ? "Pending" : String(pv), px + 14, py + 76);
    });

    var fy = 514;
    ctx.fillStyle = C.surface;
    roundRect(ctx, 60, fy, 170, 50, 12);
    ctx.fill();
    ctx.fillStyle = C.muted;
    ctx.font = "700 14px " + FONT;
    ctx.fillText("OVERALL", 76, fy + 21);
    ctx.fillStyle = C.ink;
    ctx.font = "800 24px " + FONT;
    ctx.fillText(scoreText(s.overall), 76, fy + 42);

    var facts = [
      ["RUN DATE", run.run_date_label || "Not run yet"],
      ["ELAPSED", run.elapsed_label || "Not recorded"],
      ["EST. RUN COST", run.cost_label || "Not recorded"],
      ["SEED", run.seed_id || "seed_v1_a"]
    ];
    facts.forEach(function (f, i) {
      var fx = 250 + i * 222;
      ctx.fillStyle = C.muted;
      ctx.font = "700 14px " + FONT;
      ctx.fillText(f[0], fx, fy + 21);
      ctx.fillStyle = C.ink;
      ctx.font = "600 22px " + FONT;
      ctx.fillText(fit(ctx, f[1], 206), fx, fy + 42);
    });
    ctx.textAlign = "center";
    ctx.fillStyle = C.muted;
    ctx.font = "600 16px " + FONT;
    ctx.fillText("Built by Intergalactic Services Unlimited · intergalacticunlimited.com/studio/", 600, 590);
    ctx.textAlign = "left";

    return canvas;
  }

  function whenMark(cb) {
    if (mark.complete) { cb(); return; }
    mark.onload = function () { cb(); };
    mark.onerror = function () { cb(); };
  }

  function toBlob(run) {
    return new Promise(function (resolve, reject) {
      whenMark(function () {
      var canvas = draw(run);
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error("PNG export failed"));
      }, "image/png");
      });
    });
  }

  window.OperatorBenchSnapshot = { draw: draw, toBlob: toBlob, width: 1200, height: 630 };
})();
