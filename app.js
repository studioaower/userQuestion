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

  var chIds = ["ch-1", "ch-2", "ch-3", "ch-4", "ch-5", "ch-6", "ch-7", "ch-8"];
  var navLinks = document.querySelectorAll(".nav-link");

  function onScroll() {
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

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();
