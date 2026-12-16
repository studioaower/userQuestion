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

  function copyFromElement(el, btn) {
    var text = el.innerText || el.textContent || "";
    var orig = btn.textContent;
    function done() {
      showToast("✅ 已复制到剪贴板");
      btn.textContent = "已复制 ✓";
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
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-copy-target");
      var el = document.getElementById(id);
      if (el) copyFromElement(el, btn);
    });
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
})();
