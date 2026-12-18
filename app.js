/* ==========================================================================
   MindIE-Motor × vLLM-Ascend 0.30.0 纯 HBM KV 亲和排障指南交互脚本 (app.js)
   - 交互式 load_weight 评分计算器（第 10 行真实数据 + 典型多轮会话场景）
   - 一键复制配置/话术、深浅色主题切换、章节滚动高亮与移动端目录抽屉
   ========================================================================== */

(function () {
  "use strict";

  // 1. 两个真实工程场景参数
  var SCENES = {
    row10: {
      isl: 30531,
      ep0Name: "Endpoint 2-0",
      match0: 1408,
      load0: 106791,
      ep1Name: "Endpoint 2-1",
      match1: 0,
      load1: 97134
    },
    multiturn: {
      isl: 16384,
      ep0Name: "Endpoint A",
      match0: 5632,
      load0: 115000,
      ep1Name: "Endpoint B",
      match1: 0,
      load1: 90000
    }
  };

  var activeSceneKey = "row10";

  var slider = document.getElementById("weightSlider");
  var readout = document.getElementById("weightReadout");
  var epCard0 = document.getElementById("epCard0");
  var epCard1 = document.getElementById("epCard1");
  var epTitle0 = document.getElementById("epTitle0");
  var epTitle1 = document.getElementById("epTitle1");
  var epFacts0 = document.getElementById("epFacts0");
  var epFacts1 = document.getElementById("epFacts1");
  var barCalc0 = document.getElementById("barCalc0");
  var barQueue0 = document.getElementById("barQueue0");
  var barCalc1 = document.getElementById("barCalc1");
  var barQueue1 = document.getElementById("barQueue1");
  var calcText0 = document.getElementById("calcText0");
  var calcText1 = document.getElementById("calcText1");
  var conclusion = document.getElementById("simConclusion");

  function fmtInt(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  function fmtDec(n) {
    return Number(n).toLocaleString("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  }

  function renderSimulator() {
    if (!slider) return;
    var s = SCENES[activeSceneKey];
    var w = parseFloat(slider.value) || 0.1;

    var labelSuffix = "";
    if (Math.abs(w - 1.0) < 0.001) {
      labelSuffix = "（系统默认值）";
    } else if (Math.abs(w - 0.1) < 0.001) {
      labelSuffix = "（推荐调优值）";
    }
    readout.textContent = w.toFixed(2) + labelSuffix;

    var prefill0 = s.isl - s.match0;
    var prefill1 = s.isl - s.match1;
    var wLoad0 = w * s.load0;
    var wLoad1 = w * s.load1;
    var total0 = prefill0 + wLoad0;
    var total1 = prefill1 + wLoad1;

    var maxTotal = Math.max(total0, total1, 1);
    barCalc0.style.width = ((prefill0 / maxTotal) * 100).toFixed(1) + "%";
    barQueue0.style.width = ((wLoad0 / maxTotal) * 100).toFixed(1) + "%";
    barCalc1.style.width = ((prefill1 / maxTotal) * 100).toFixed(1) + "%";
    barQueue1.style.width = ((wLoad1 / maxTotal) * 100).toFixed(1) + "%";

    epTitle0.innerHTML =
      "<code>" + s.ep0Name + "</code>（本地 HBM 命中 <strong>" + fmtInt(s.match0) + "</strong> tokens）";
    epTitle1.innerHTML =
      "<code>" + s.ep1Name + "</code>（本地 HBM 命中 <strong>0</strong> tokens）";

    epFacts0.innerHTML =
      "剩余需算 tokens：<code>" +
      fmtInt(s.isl) +
      " - " +
      fmtInt(s.match0) +
      " = " +
      fmtInt(prefill0) +
      "</code> &nbsp;|&nbsp; 当前在途账面负载：<code>" +
      fmtInt(s.load0) +
      "</code>";
    epFacts1.innerHTML =
      "剩余需算 tokens：<code>" +
      fmtInt(s.isl) +
      " - 0 = " +
      fmtInt(prefill1) +
      "</code> &nbsp;|&nbsp; 当前在途账面负载：<code>" +
      fmtInt(s.load1) +
      "</code>";

    calcText0.innerHTML =
      "综合代价 = " +
      fmtInt(prefill0) +
      " + " +
      w.toFixed(2) +
      " × " +
      fmtInt(s.load0) +
      " = <strong>" +
      fmtDec(total0) +
      "</strong>";
    calcText1.innerHTML =
      "综合代价 = " +
      fmtInt(prefill1) +
      " + " +
      w.toFixed(2) +
      " × " +
      fmtInt(s.load1) +
      " = <strong>" +
      fmtDec(total1) +
      "</strong>";

    var deltaM = s.match0 - s.match1;
    var deltaL = s.load0 - s.load1;
    var wCritical = deltaM / deltaL;
    var ep0Wins = total0 <= total1;

    epCard0.classList.toggle("winner-good", ep0Wins);
    epCard1.classList.toggle("winner-bad", !ep0Wins);

    if (ep0Wins) {
      conclusion.className = "sim-plain-conclusion conclusion-good";
      conclusion.innerHTML =
        "<strong>✅ 当前选点结果：选中 <code>" +
        s.ep0Name +
        "</code>（成功复用本地 HBM 中的 " +
        fmtInt(s.match0) +
        " tokens 缓存）</strong><br />" +
        "将 <code>load_weight</code> 设为 <code>" +
        w.toFixed(2) +
        "</code>（小于本场景临界翻转阈值 <code>" +
        fmtInt(deltaM) +
        " / " +
        fmtInt(deltaL) +
        " = " +
        wCritical.toFixed(3) +
        "</code>）后，未扣减 MemCache 命中的虚高账面负载差（<code>" +
        fmtInt(deltaL) +
        "</code>）被折算为 <code>" +
        fmtDec(deltaL * w) +
        "</code>，不再掩盖 <code>" +
        fmtInt(deltaM) +
        "</code> tokens 的真实本地 HBM 命中收益。";
    } else {
      conclusion.className = "sim-plain-conclusion conclusion-bad";
      conclusion.innerHTML =
        "<strong>⚠️ 当前选点结果：退化为负载均衡，选中 0 命中的 <code>" +
        s.ep1Name +
        "</code>（放弃了 <code>" +
        s.ep0Name +
        "</code> 的 " +
        fmtInt(s.match0) +
        " tokens HBM 缓存）</strong><br />" +
        "当前 <code>load_weight = " +
        w.toFixed(2) +
        "</code> 高于临界翻转阈值 <code>" +
        wCritical.toFixed(3) +
        "</code>：加权后的虚高账面负载差（<code>" +
        fmtDec(deltaL * w) +
        "</code>）大于 HBM 命中收益（<code>" +
        fmtInt(deltaM) +
        "</code>），导致调度结果与不开亲和的 <code>load_balance</code> 完全一致。请向左拖动滑块至 <code>0.10</code> 观察翻转。";
    }
  }

  if (slider) {
    slider.addEventListener("input", renderSimulator);
  }

  document.querySelectorAll(".sim-qbtn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var w = btn.getAttribute("data-w");
      if (slider && w) {
        slider.value = w;
        renderSimulator();
      }
    });
  });

  document.querySelectorAll(".scene-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".scene-btn").forEach(function (b) {
        b.classList.remove("active");
      });
      btn.classList.add("active");
      var sc = btn.getAttribute("data-scene");
      if (SCENES[sc]) {
        activeSceneKey = sc;
        renderSimulator();
      }
    });
  });

  renderSimulator();

  // --------------------------------------------------------------------------
  // 2. 一键复制配置与话术
  // --------------------------------------------------------------------------
  var toast = document.getElementById("toast");
  var toastTimer = null;

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove("show");
    }, 2200);
  }

  function extractCleanCopyText(el) {
    if (el.classList && el.classList.contains("cfg-copy-safe")) {
      var clone = el.cloneNode(true);
      clone.querySelectorAll(".cfg-cm-wrap").forEach(function (n) {
        n.remove();
      });
      return (clone.textContent || "")
        .split("\n")
        .map(function (l) {
          return l.replace(/[ \t]+$/g, "");
        })
        .join("\n")
        .replace(/^\n+|\n+$/g, "");
    }
    var tag = (el.tagName || "").toUpperCase();
    return tag === "PRE" || tag === "CODE"
      ? el.textContent || ""
      : el.innerText || el.textContent || "";
  }

  function copyFromElement(el, btn) {
    var isCleanCfg = !!(el.classList && el.classList.contains("cfg-copy-safe"));
    var text = extractCleanCopyText(el);
    var orig = btn.textContent;
    function done() {
      showToast(
        isCleanCfg
          ? "✅ 已复制纯 JSON（已自动去除中文注释，可直接粘贴保存）"
          : "✅ 已复制到剪贴板"
      );
      btn.textContent = isCleanCfg ? "已复制纯 JSON ✓" : "已复制 ✓";
      setTimeout(function () {
        btn.textContent = orig;
      }, 1800);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text, done);
      });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      cb();
    } catch (_e) {
      showToast("请手动选中文本复制");
    }
    document.body.removeChild(ta);
  }

  document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function (ev) {
      if (btn.closest("summary")) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      var id = btn.getAttribute("data-copy-target");
      var el = document.getElementById(id);
      if (el) copyFromElement(el, btn);
    });
  });

  // 手动鼠标划选 .cfg-copy-safe 高亮配置块时，同样自动剥离全部 .cfg-cm-wrap 中文注释
  document.addEventListener("copy", function (e) {
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    function closestSafe(n) {
      while (n && n.nodeType !== 1) n = n.parentNode;
      return n && n.closest ? n.closest(".cfg-copy-safe") : null;
    }
    var range = sel.getRangeAt(0);
    var anc = range.commonAncestorContainer;
    var hasSafe =
      closestSafe(sel.anchorNode) ||
      closestSafe(sel.focusNode) ||
      (anc && anc.nodeType === 1 && anc.querySelector && anc.querySelector(".cfg-copy-safe"));
    if (!hasSafe) return;
    var frag = range.cloneContents();
    frag.querySelectorAll(".cfg-cm-wrap").forEach(function (el) {
      el.remove();
    });
    var cleaned = (frag.textContent || "")
      .split("\n")
      .map(function (l) {
        return l.replace(/[ \t]+$/g, "");
      })
      .join("\n")
      .replace(/^\n+|\n+$/g, "");
    if (e.clipboardData) {
      e.clipboardData.setData("text/plain", cleaned);
      e.preventDefault();
    }
  });

  // --------------------------------------------------------------------------
  // 3. 深浅色主题切换（默认浅色 light，支持深色切换）
  // --------------------------------------------------------------------------
  var root = document.documentElement;
  var themeBtn = document.getElementById("themeBtn");
  var themeBtnMobile = document.getElementById("themeBtnMobile");
  var themeIcon = document.getElementById("themeIcon");
  var themeText = document.getElementById("themeText");

  function setTheme(t) {
    root.setAttribute("data-theme", t);
    try {
      localStorage.setItem("motor_hbm_doc_theme", t);
    } catch (_e) {}
    if (themeIcon && themeText) {
      if (t === "dark") {
        themeIcon.textContent = "☀️";
        themeText.textContent = "切换浅色模式";
      } else {
        themeIcon.textContent = "🌙";
        themeText.textContent = "切换深色模式";
      }
    }
    if (themeBtnMobile) {
      themeBtnMobile.textContent = t === "dark" ? "☀️" : "🌙";
    }
  }

  try {
    var saved = localStorage.getItem("motor_hbm_doc_theme");
    if (saved === "dark" || saved === "light") {
      setTheme(saved);
    }
  } catch (_e) {}

  function toggleTheme() {
    var cur = root.getAttribute("data-theme") || "light";
    setTheme(cur === "light" ? "dark" : "light");
  }

  if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
  if (themeBtnMobile) themeBtnMobile.addEventListener("click", toggleTheme);

  // --------------------------------------------------------------------------
  // 4. 移动端目录抽屉 & 滚动目录高亮
  // --------------------------------------------------------------------------
  var sidebar = document.getElementById("sidebar");
  var mask = document.getElementById("sidebarMask");
  var menuBtn = document.getElementById("menuBtn");

  function closeMenu() {
    if (sidebar) sidebar.classList.remove("open");
    if (mask) mask.classList.remove("open");
  }

  if (menuBtn) {
    menuBtn.addEventListener("click", function () {
      if (sidebar) sidebar.classList.toggle("open");
      if (mask) mask.classList.toggle("open");
    });
  }
  if (mask) mask.addEventListener("click", closeMenu);

  document.querySelectorAll(".nav-link").forEach(function (a) {
    a.addEventListener("click", closeMenu);
  });

  var navLinks = document.querySelectorAll(".nav-link");
  var chIds = [];
  navLinks.forEach(function (link) {
    var t = link.getAttribute("data-target");
    if (t) chIds.push(t);
  });

  function onScroll() {
    if (!chIds.length) return;
    var y = window.scrollY + 140;
    var active = chIds[0];
    chIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.offsetTop <= y) active = id;
    });
    navLinks.forEach(function (link) {
      link.classList.toggle("active", link.getAttribute("data-target") === active);
    });
  }

  if (chIds.length) {
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // --------------------------------------------------------------------------
  // 5. 案例 02 专属：Prometheus expfmt 严格解析校验与 awk 同名族归并模拟器
  // --------------------------------------------------------------------------
  var promInput = document.getElementById("promInput");
  var promResult = document.getElementById("promResult");
  var btnValidateProm = document.getElementById("btnValidateProm");
  var btnFixProm = document.getElementById("btnFixProm");

  var PROM_PRESETS = {
    instance_bug: [
      "# --- Prefill 实例块 (instance_id=\"1\", role=\"prefill\", 真实环境约 459 行) ---",
      "# HELP http_request_duration_highr_seconds Latency with many buckets but no API specific labels.",
      "# TYPE http_request_duration_highr_seconds histogram",
      "http_request_duration_highr_seconds_bucket{instance_id=\"1\",role=\"prefill\",le=\"0.05\"} 12.0",
      "http_request_duration_highr_seconds_bucket{instance_id=\"1\",role=\"prefill\",le=\"+Inf\"} 18.0",
      "http_request_duration_highr_seconds_count{instance_id=\"1\",role=\"prefill\"} 18.0",
      "http_request_duration_highr_seconds_sum{instance_id=\"1\",role=\"prefill\"} 4.31",
      "# HELP vllm:num_requests_running Number of requests in model execution batches.",
      "# TYPE vllm:num_requests_running gauge",
      "vllm:num_requests_running{instance_id=\"1\",role=\"prefill\",model_name=\"glm5\"} 3.0",
      "# --- Decode 实例块直接拼接在下方 (在四机 A3 真实环境中此处正好为第 460 行!) ---",
      "# HELP http_request_duration_highr_seconds Latency with many buckets but no API specific labels.",
      "# TYPE http_request_duration_highr_seconds histogram",
      "http_request_duration_highr_seconds_bucket{instance_id=\"2\",role=\"decode\",le=\"0.05\"} 85.0",
      "http_request_duration_highr_seconds_bucket{instance_id=\"2\",role=\"decode\",le=\"+Inf\"} 120.0",
      "http_request_duration_highr_seconds_count{instance_id=\"2\",role=\"decode\"} 120.0",
      "http_request_duration_highr_seconds_sum{instance_id=\"2\",role=\"decode\"} 61.8",
      "# HELP vllm:num_requests_running Number of requests in model execution batches.",
      "# TYPE vllm:num_requests_running gauge",
      "vllm:num_requests_running{instance_id=\"2\",role=\"decode\",model_name=\"glm5\"} 29.0"
    ].join("\n"),
    naive_strip_bug: [
      "# --- 错误做法演示：仅用 grep/awk 删掉了第二条 # HELP / # TYPE，但样本行与其它指标交错 ---",
      "# HELP http_request_duration_highr_seconds Latency with many buckets but no API specific labels.",
      "# TYPE http_request_duration_highr_seconds histogram",
      "http_request_duration_highr_seconds_bucket{role=\"prefill\",le=\"+Inf\"} 18.0",
      "http_request_duration_highr_seconds_count{role=\"prefill\"} 18.0",
      "http_request_duration_highr_seconds_sum{role=\"prefill\"} 4.31",
      "# HELP vllm:num_requests_running Number of requests in model execution batches.",
      "# TYPE vllm:num_requests_running gauge",
      "vllm:num_requests_running{role=\"prefill\",model_name=\"glm5\"} 3.0",
      "http_request_duration_highr_seconds_bucket{role=\"decode\",le=\"+Inf\"} 120.0",
      "http_request_duration_highr_seconds_count{role=\"decode\"} 120.0",
      "http_request_duration_highr_seconds_sum{role=\"decode\"} 61.8"
    ].join("\n"),
    coordinator_dp_ok: [
      "# --- 单次直调 Coordinator GET /metrics?type=dp (name_to_meta 字典自动归并 P + D 所有 DP) ---",
      "# HELP http_request_duration_highr_seconds Latency with many buckets but no API specific labels.",
      "# TYPE http_request_duration_highr_seconds histogram",
      "http_request_duration_highr_seconds_bucket{dp_rank=\"0\",role=\"prefill\",instance_id=\"1\",pod_ip=\"10.0.0.1\",le=\"0.05\"} 12.0",
      "http_request_duration_highr_seconds_bucket{dp_rank=\"0\",role=\"prefill\",instance_id=\"1\",pod_ip=\"10.0.0.1\",le=\"+Inf\"} 18.0",
      "http_request_duration_highr_seconds_count{dp_rank=\"0\",role=\"prefill\",instance_id=\"1\",pod_ip=\"10.0.0.1\"} 18.0",
      "http_request_duration_highr_seconds_sum{dp_rank=\"0\",role=\"prefill\",instance_id=\"1\",pod_ip=\"10.0.0.1\"} 4.31",
      "http_request_duration_highr_seconds_bucket{dp_rank=\"0\",role=\"decode\",instance_id=\"2\",pod_ip=\"10.0.0.2\",le=\"0.05\"} 85.0",
      "http_request_duration_highr_seconds_bucket{dp_rank=\"0\",role=\"decode\",instance_id=\"2\",pod_ip=\"10.0.0.2\",le=\"+Inf\"} 120.0",
      "http_request_duration_highr_seconds_count{dp_rank=\"0\",role=\"decode\",instance_id=\"2\",pod_ip=\"10.0.0.2\"} 120.0",
      "http_request_duration_highr_seconds_sum{dp_rank=\"0\",role=\"decode\",instance_id=\"2\",pod_ip=\"10.0.0.2\"} 61.8",
      "# HELP vllm:num_requests_running Number of requests in model execution batches.",
      "# TYPE vllm:num_requests_running gauge",
      "vllm:num_requests_running{dp_rank=\"0\",role=\"prefill\",instance_id=\"1\",pod_ip=\"10.0.0.1\",model_name=\"glm5\"} 3.0",
      "vllm:num_requests_running{dp_rank=\"0\",role=\"decode\",instance_id=\"2\",pod_ip=\"10.0.0.2\",model_name=\"glm5\"} 29.0"
    ].join("\n")
  };

  function inferBaseFamily(sampleName, knownTypes) {
    if (knownTypes[sampleName]) return sampleName;
    var suffixes = ["_bucket", "_count", "_sum"];
    for (var i = 0; i < suffixes.length; i++) {
      var sfx = suffixes[i];
      if (sampleName.length > sfx.length && sampleName.slice(-sfx.length) === sfx) {
        var base = sampleName.slice(0, -sfx.length);
        if (knownTypes[base] === "histogram" || knownTypes[base] === "summary") {
          return base;
        }
      }
    }
    return sampleName;
  }

  function validatePrometheusText(raw) {
    var lines = raw.split(/\r?\n/);
    var seenHelp = {};
    var seenType = {};
    var closedFamilies = {};
    var currentFamily = null;
    var sampleCount = 0;

    for (var i = 0; i < lines.length; i++) {
      var lineNo = i + 1;
      var line = lines[i].trim();
      if (!line) continue;

      if (line.indexOf("# HELP ") === 0) {
        var hp = line.split(/\s+/);
        var hName = hp[2] || "";
        if (!hName) {
          return { ok: false, line: lineNo, err: "HELP 行缺少指标名" };
        }
        if (seenHelp[hName]) {
          return {
            ok: false,
            line: lineNo,
            firstLine: seenHelp[hName],
            metric: hName,
            err: 'text format parsing error in line ' + lineNo + ': second HELP line for metric name "' + hName + '"'
          };
        }
        if (currentFamily && currentFamily !== hName) {
          closedFamilies[currentFamily] = true;
        }
        seenHelp[hName] = lineNo;
        currentFamily = hName;
        continue;
      }

      if (line.indexOf("# TYPE ") === 0) {
        var tp = line.split(/\s+/);
        var tName = tp[2] || "";
        var tKind = (tp[3] || "").toLowerCase();
        if (!tName || !tKind) {
          return { ok: false, line: lineNo, err: "TYPE 行格式非法" };
        }
        if (seenType[tName]) {
          return {
            ok: false,
            line: lineNo,
            firstLine: seenType[tName].line,
            metric: tName,
            err: 'text format parsing error in line ' + lineNo + ': second TYPE line for metric name "' + tName + '"'
          };
        }
        if (currentFamily && currentFamily !== tName) {
          closedFamilies[currentFamily] = true;
        }
        seenType[tName] = { line: lineNo, kind: tKind };
        currentFamily = tName;
        continue;
      }

      if (line.charAt(0) === "#") continue;

      var m = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{.*\})?\s+\S+/);
      if (!m) {
        return { ok: false, line: lineNo, err: "第 " + lineNo + " 行样本格式无法解析" };
      }
      var sName = m[1];
      var typeMap = {};
      Object.keys(seenType).forEach(function (k) {
        typeMap[k] = seenType[k].kind;
      });
      var fam = inferBaseFamily(sName, typeMap);
      if (closedFamilies[fam] && fam !== currentFamily) {
        return {
          ok: false,
          line: lineNo,
          metric: fam,
          err:
            'text format parsing error in line ' +
            lineNo +
            ': metric family "' +
            fam +
            '" Samples 与其它指标族交错出现（不能只删 # HELP/# TYPE，必须把同名族样本归并到一起！）'
        };
      }
      if (currentFamily && currentFamily !== fam) {
        closedFamilies[currentFamily] = true;
      }
      currentFamily = fam;
      sampleCount++;
    }

    var famCount = Object.keys(seenType).length || Object.keys(seenHelp).length;
    return { ok: true, families: famCount, samples: sampleCount };
  }

  function mergePrometheusFamilies(raw) {
    var lines = raw.split(/\r?\n/);
    var order = [];
    var seen = {};
    var help = {};
    var type = {};
    var body = {};
    var cur = "";

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf("# HELP ") === 0) {
        cur = line.split(/\s+/)[2] || "";
        if (cur && !seen[cur]) {
          seen[cur] = true;
          order.push(cur);
        }
        if (cur && !help[cur]) help[cur] = line;
        continue;
      }
      if (line.indexOf("# TYPE ") === 0) {
        cur = line.split(/\s+/)[2] || "";
        if (cur && !seen[cur]) {
          seen[cur] = true;
          order.push(cur);
        }
        if (cur && !type[cur]) type[cur] = line;
        continue;
      }
      if (line.charAt(0) === "#") continue;
      if (cur) {
        if (!body[cur]) body[cur] = [];
        body[cur].push(line);
      }
    }

    var out = [];
    order.forEach(function (k) {
      if (help[k]) out.push(help[k]);
      if (type[k]) out.push(type[k]);
      if (body[k] && body[k].length) {
        Array.prototype.push.apply(out, body[k]);
      }
    });
    return out.join("\n") + (out.length ? "\n" : "");
  }

  function renderPromValidation() {
    if (!promInput || !promResult) return;
    var res = validatePrometheusText(promInput.value);
    if (res.ok) {
      promResult.className = "sim-plain-conclusion conclusion-good";
      promResult.innerHTML =
        "<strong>✅ expfmt.TextParser 校验通过（AOM 可正常入库）</strong><br />" +
        "共解析出 <strong>" +
        res.families +
        "</strong> 个唯一指标族、<strong>" +
        res.samples +
        "</strong> 条样本行，无重复 <code># HELP</code> / <code># TYPE</code> 且无样本交错，<code>modelarts-metric-collector</code> 将完整上报全部指标。";
    } else {
      promResult.className = "sim-plain-conclusion conclusion-bad";
      promResult.innerHTML =
        "<strong>❌ modelarts-metric-collector 解析失败（本轮采集指标数将直接归 0！）</strong><br />" +
        "报错原文：<code>Failed to parse open metrics text, '" +
        res.err +
        "'</code>" +
        (res.firstLine
          ? "<br />定位说明：指标族 <code>" +
            res.metric +
            "</code> 已在第 <strong>" +
            res.firstLine +
            "</strong> 行声明过一次，第 <strong>" +
            res.line +
            "</strong> 行再次出现重复声明，触发 <code>user_defined_command.go:57] The number of metrics obtained using the command is 0</code>。"
          : "");
    }
  }

  if (promInput) {
    promInput.value = PROM_PRESETS.instance_bug;
    renderPromValidation();

    promInput.addEventListener("input", renderPromValidation);

    document.querySelectorAll("[data-prom-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll("[data-prom-preset]").forEach(function (b) {
          b.classList.remove("active");
        });
        btn.classList.add("active");
        var key = btn.getAttribute("data-prom-preset");
        if (PROM_PRESETS[key]) {
          promInput.value = PROM_PRESETS[key];
          renderPromValidation();
        }
      });
    });

    if (btnValidateProm) {
      btnValidateProm.addEventListener("click", renderPromValidation);
    }

    if (btnFixProm) {
      btnFixProm.addEventListener("click", function () {
        promInput.value = mergePrometheusFamilies(promInput.value);
        renderPromValidation();
        showToast("✅ 已执行 awk 同名指标族归并");
      });
    }
  }

  // --------------------------------------------------------------------------
  // 6. 基础必修篇 (motor-deploy.html) 专属：5 种部署形态与标准命令速选工作台
  // --------------------------------------------------------------------------
  var wbScene = document.getElementById("wbScene");
  var wbDeps = document.getElementById("wbDeps");
  var wbArtifacts = document.getElementById("wbArtifacts");
  var wbConfigCode = document.getElementById("wbConfigCode");
  var wbCmdCode = document.getElementById("wbCmdCode");

  var DEPLOY_WB_MODES = {
    docker_single: {
      scene:
        "<strong>新人 5 分钟极速练手 / 单机 PoC 联调首选</strong>：在一台至少有 2 张空闲 NPU 卡的昇腾服务器上，用 1 个 Docker 容器拉起 <code>Controller + Coordinator + 1P + 1D</code> 全链路。",
      deps:
        "纯宿主机 <strong>Docker + 昇腾 NPU 驱动固件</strong>（无需安装 Kubernetes、无需任何 CRD）；要求单机卡数满足 P+D 总卡数，且同容器内各组件监听端口错位。",
      artifacts:
        "宿主机隔离工作区：<code>examples/motor_workspace/motor-single/single/{configmap/, start_motor.sh, log/}</code>；容器内自动生成 <code>single_container_ports.env</code>。",
      json: JSON.stringify(
        {
          version: "v2.0",
          motor_deploy_config: {
            job_id: "mindie-motor",
            deploy_mode: "single_container",
            hardware_type: "800I_A2",
            image_name: "mindie-motor:3.3.0",
            weight_mount_path: "/mnt/weight",
            dshm_size: "16Gi",
            p_instances_num: 1,
            single_p_instance_pod_num: 1,
            p_pod_npu_num: 1,
            d_instances_num: 1,
            single_d_instance_pod_num: 1,
            d_pod_npu_num: 1
          },
          motor_controller_config: {
            controller_api_host: "127.0.0.1",
            controller_api_port: 2026,
            observability_api_port: 2027
          },
          motor_coordinator_config: {
            api_config: {
              coordinator_api_infer_port: 1025,
              coordinator_api_mgmt_port: 1026,
              coordinator_obs_port: 1027
            },
            scheduler_config: {
              deploy_mode: "pd_disaggregation_single_container",
              prefill_scheduler_type: "load_balance",
              decode_scheduler_type: "load_balance"
            }
          }
        },
        null,
        2
      ),
      cmds: [
        "# [1] 部署启动（替换为 ip -4 route get 8.8.8.8 查出的真实宿主机 IP 与物理网卡名）",
        "cd MindIE-Motor/examples/deployer",
        "python3 docker_deploy.py \\",
        "  --config_dir ./my_single_cfg \\",
        "  --container-name motor-single \\",
        "  --devices 0,1 \\",
        "  --pod-ip 192.168.1.100 \\",
        "  --nic-name enp189s0f0",
        "",
        "# [2] 探活验证与首条 OpenAI 推理请求",
        "curl -i http://127.0.0.1:1026/readiness",
        "curl http://127.0.0.1:1025/v1/models",
        "",
        "# [3] 停止进程（运行终端按 Ctrl+C 不删容器，可 docker exec 进容器带 --start 秒级复拉）与彻底清理",
        "docker rm -f motor-single"
      ].join("\n")
    },
    docker_multi: {
      scene:
        "<strong>无 K8s 裸金属多机（或单机多容器分卡）PD 分离环境</strong>：按角色在多台物理机分别启动管理容器（<code>coordinator,controller</code>）、可选 <code>kv_store</code>、<code>prefill</code> 与 <code>decode</code> 容器。",
      deps:
        "各节点安装 <strong>Docker + 昇腾驱动 + RoCE/HCCS 互通网络</strong>，各机相同路径挂载模型权重与同一份配置目录；<code>deploy_mode</code> 保持多容器值（如 <code>\"infer_service_set\"</code>），切勿写成 <code>\"single_container\"</code>。",
      artifacts:
        "每台服务器各自生成 <code>examples/motor_workspace/&lt;container&gt;/&lt;ctrl|p0|d0|kvs|kvc&gt;/{configmap/, start_motor.sh, log/}</code>；未显式指定时自动将 Controller 迁至 <code>2026/2027</code> 防冲突。",
      json: JSON.stringify(
        {
          version: "v2.0",
          motor_deploy_config: {
            job_id: "mindie-motor",
            deploy_mode: "infer_service_set",
            hardware_type: "800I_A2",
            image_name: "mindie-motor:3.3.0",
            weight_mount_path: "/mnt/weight",
            dshm_size: "32Gi",
            p_instances_num: 1,
            single_p_instance_pod_num: 1,
            p_pod_npu_num: 4,
            d_instances_num: 1,
            single_d_instance_pod_num: 1,
            d_pod_npu_num: 4
          },
          motor_coordinator_config: {
            scheduler_config: {
              deploy_mode: "pd_separate",
              prefill_scheduler_type: "load_balance",
              decode_scheduler_type: "load_balance"
            }
          }
        },
        null,
        2
      ),
      cmds: [
        "# [1] 先自动打印全集群各机器分步命令清单（不实际建容器）",
        "cd MindIE-Motor/examples/deployer",
        "python3 docker_deploy.py --config_dir ./my_multi_cfg --show-commands",
        "",
        "# Server 1 (192.168.1.101): 先启控制面，再启 Prefill 实例 p0",
        "python3 docker_deploy.py --config_dir ./my_multi_cfg --role coordinator,controller \\",
        "  --container-name motor-ctrl --pod-ip 192.168.1.101 --nic-name enp189s0f0",
        "python3 docker_deploy.py --config_dir ./my_multi_cfg --role prefill --instance-name p0 \\",
        "  --container-name motor-p0 --devices 0,1,2,3 --pod-ip 192.168.1.101 --nic-name enp189s0f0 \\",
        "  --coordinator-ip 192.168.1.101 --controller-ip 192.168.1.101",
        "",
        "# Server 2 (192.168.1.102): 启动 Decode 实例 d0",
        "python3 docker_deploy.py --config_dir ./my_multi_cfg --role decode --instance-name d0 \\",
        "  --container-name motor-d0 --devices 0,1,2,3 --pod-ip 192.168.1.102 --nic-name enp189s0f0 \\",
        "  --coordinator-ip 192.168.1.101 --controller-ip 192.168.1.101",
        "",
        "# [2] 跨机探活验证",
        "curl -i http://192.168.1.101:1026/readiness",
        "",
        "# [3] 清理各台机器上的容器（若启用了伴生容器一并清理 motor-kvc / motor-ctrl-vllm-render）",
        "docker rm -f motor-p0 motor-ctrl   # 在 Server 1 执行",
        "docker rm -f motor-d0              # 在 Server 2 执行"
      ].join("\n")
    },
    k8s_multi: {
      scene:
        "<strong>通用标准 K8s 集群生产/测试首选</strong>：集群未安装华为 MindCluster <code>InferServiceSet</code> 或 <code>RBG</code> CRD 时，使用纯原生 K8s <code>Deployment + Service + ConfigMap</code> 编排多机 PD 分离。",
      deps:
        "标准 K8s 集群 + <strong>Ascend Device Plugin</strong>（上报 <code>huawei.com/Ascend910</code> 或 <code>huawei.com/npu</code>）+ 节点标签（如 <code>accelerator=huawei-Ascend910</code>）；<strong>零额外 CRD 依赖</strong>。注意：<code>v3.3.0</code> 值为 <code>\"multi_deployment\"</code>（旧版 <code>3.2.0</code> 为 <code>\"multi_deployment_yaml\"</code>）。",
      artifacts:
        "<code>examples/deployer/output_yamls/</code> 下生成 <code>mindie_motor_controller.yaml</code>、<code>mindie_motor_coordinator.yaml</code>、<code>vllm_p0.yaml</code>、<code>vllm_d0.yaml</code> 及可选组件 YAML，并直接下发 <code>ConfigMap/motor-config</code>。",
      json: JSON.stringify(
        {
          version: "v2.0",
          motor_deploy_config: {
            job_id: "mindie-motor",
            deploy_mode: "multi_deployment",
            hardware_type: "800I_A2",
            image_name: "mindie-motor:3.3.0",
            weight_mount_path: "/mnt/share/weights",
            dshm_size: "32Gi",
            p_instances_num: 1,
            single_p_instance_pod_num: 1,
            p_pod_npu_num: 8,
            d_instances_num: 1,
            single_d_instance_pod_num: 2,
            d_pod_npu_num: 8,
            coordinator_infer_node_port: 31015,
            coordinator_obs_node_port: 31017
          },
          motor_coordinator_config: {
            scheduler_config: {
              deploy_mode: "pd_separate",
              prefill_scheduler_type: "load_balance",
              decode_scheduler_type: "load_balance"
            }
          }
        },
        null,
        2
      ),
      cmds: [
        "# [1] 先 --dry-run 预检渲染 output_yamls/，确认无误后正式部署（内网无 TLS 加 --skip-check）",
        "cd MindIE-Motor/examples/deployer",
        "python3 deploy.py --config_dir ./my_k8s_cfg --dry-run --skip-check",
        "python3 deploy.py --config_dir ./my_k8s_cfg --skip-check",
        "",
        "# [2] 盯 Pod 就绪状态、查实例拓扑与 NodePort 31015 推理验证",
        "kubectl get cm,svc,pods -n mindie-motor -o wide",
        "curl http://<任意K8s节点IP>:31017/instances",
        "curl http://<任意K8s节点IP>:31015/v1/models",
        "",
        "# [3] 标准卸载清理（注意：deploy.py 没有 --delete 参数，必须用 delete.sh！）",
        "bash ./delete.sh mindie-motor"
      ].join("\n")
    },
    k8s_iss: {
      scene:
        "<strong>昇腾智算集群生产主力推荐（默认模式）</strong>：已部署华为 MindCluster 套件的 A2 / A3 超节点 / A5 集群，需要超节点拓扑亲和（<code>sp-block</code>）、Volcano 成组调度、硬件故障感知重调度与同 Namespace 多服务隔离。",
      deps:
        "K8s + <strong>MindCluster Infer Operator</strong>（<code>mindcluster.huawei.com/v1</code> <code>InferServiceSet</code> CRD）+ <strong>Volcano</strong>（Gang Scheduling）+ <strong>Ascend Device Plugin / ClusterD</strong>。",
      artifacts:
        "单服务生成 <code>output_yamls/infer_service.yaml</code>（开启 <code>enable_multi_service: true</code> 时生成在 <code>output_yamls/&lt;job_id&gt;/&lt;service_id&gt;/infer_service.yaml</code>）+ 集群内 <code>ConfigMap/motor-config</code>。",
      json: JSON.stringify(
        {
          version: "v2.0",
          motor_deploy_config: {
            job_id: "mindie-motor",
            deploy_mode: "infer_service_set",
            hardware_type: "800I_A3",
            image_name: "mindie-motor:3.3.0",
            weight_mount_path: "/mnt/share/weights",
            dshm_size: "64Gi",
            p_instances_num: 2,
            single_p_instance_pod_num: 1,
            p_pod_npu_num: 16,
            d_instances_num: 1,
            single_d_instance_pod_num: 2,
            d_pod_npu_num: 16
          },
          motor_coordinator_config: {
            scheduler_config: {
              deploy_mode: "pd_separate",
              prefill_scheduler_type: "load_balance",
              decode_scheduler_type: "load_balance"
            }
          }
        },
        null,
        2
      ),
      cmds: [
        "# [1] 干跑校验渲染单文件 infer_service.yaml，随后一键下发并监控进度",
        "cd MindIE-Motor/examples/deployer",
        "python3 deploy.py --config_dir ./my_iss_cfg --dry-run --skip-check",
        "python3 deploy.py --config_dir ./my_iss_cfg --skip-check",
        "",
        "# [2] 查看 InferServiceSet CRD 与全集群 Pod 就绪情况",
        "kubectl get inferserviceset,pods,svc -n mindie-motor -o wide",
        "curl http://<任意K8s节点IP>:31017/instances",
        "",
        "# [3] 白名单 10s 免重启热更（严禁与 --dry-run 同时传！）与标准卸载",
        "# python3 deploy.py --config_dir ./my_iss_cfg --update_config --skip-check",
        "bash ./delete.sh mindie-motor"
      ].join("\n")
    },
    k8s_rbg: {
      scene:
        "<strong>云原生 RoleBasedGroup (RBG) 生态生产集群</strong>：采用社区/云厂商 <code>workloads.x-k8s.io/v1alpha2</code> <code>RoleBasedGroup</code> 统一编排最多 9 类角色槽位，并配合 K8s HPA 实现角色级自动弹性伸缩。",
      deps:
        "K8s + <strong>RBG Operator</strong>（<code>RoleBasedGroup</code> 与 <code>RoleBasedGroupScalingAdapter</code> CRD）+ <strong>Ascend Device Plugin</strong> + 可选 Volcano。",
      artifacts:
        "<code>output_yamls/&lt;job_id&gt;/&lt;rbg_name&gt;/</code> 下生成 5 份分层清单：<code>prerequisites.yaml</code>、<code>services.yaml</code>、<code>policy.yaml</code>、<code>rbg.yaml</code>、<code>hpas.yaml</code>（环境变量直写 Pod Spec）。",
      json: JSON.stringify(
        {
          version: "v2.0",
          motor_deploy_config: {
            job_id: "mindie-motor",
            deploy_mode: "rbg",
            hardware_type: "800I_A2",
            image_name: "mindie-motor:3.3.0",
            weight_mount_path: "/mnt/share/weights",
            dshm_size: "32Gi",
            p_instances_num: 1,
            single_p_instance_pod_num: 1,
            p_pod_npu_num: 8,
            d_instances_num: 1,
            single_d_instance_pod_num: 1,
            d_pod_npu_num: 8
          },
          motor_coordinator_config: {
            scheduler_config: {
              deploy_mode: "pd_separate",
              prefill_scheduler_type: "load_balance",
              decode_scheduler_type: "load_balance"
            }
          }
        },
        null,
        2
      ),
      cmds: [
        "# [1] 预渲染 5 份 RBG YAML 清单并正式原子提交（自动绑定 OwnerReference 与 ScalingAdapter）",
        "cd MindIE-Motor/examples/deployer",
        "python3 deploy.py --config_dir ./my_rbg_cfg --dry-run --skip-check",
        "python3 deploy.py --config_dir ./my_rbg_cfg --skip-check",
        "",
        "# [2] 检查 RoleBasedGroup 资源及下属角色 Pod 状态",
        "kubectl get rbg,pods,svc -n mindie-motor -o wide",
        "curl http://<任意K8s节点IP>:31015/v1/models",
        "",
        "# [3] RBG 模式专用清理命令（或 bash ./delete.sh mindie-motor）",
        "MOTOR_DEPLOY_MODE=rbg bash ../cloud_native_deploy/cleanup.sh \"mindie-motor\""
      ].join("\n")
    }
  };

  function renderDeployWorkbench(modeKey) {
    var m = DEPLOY_WB_MODES[modeKey];
    if (!m || !wbScene || !wbDeps || !wbArtifacts || !wbConfigCode || !wbCmdCode) return;
    wbScene.innerHTML = m.scene;
    wbDeps.innerHTML = m.deps;
    wbArtifacts.innerHTML = m.artifacts;
    wbConfigCode.textContent = m.json;
    wbCmdCode.textContent = m.cmds;
  }

  if (wbScene && wbConfigCode && wbCmdCode) {
    renderDeployWorkbench("docker_single");
    document.querySelectorAll("[data-wb-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-wb-mode");
        if (!DEPLOY_WB_MODES[key]) return;
        document.querySelectorAll("[data-wb-mode]").forEach(function (b) {
          b.classList.remove("active");
        });
        btn.classList.add("active");
        renderDeployWorkbench(key);
      });
    });
  }
})();
