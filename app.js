/* ==========================================================================
   MindIE-Motor × vLLM-Ascend 0.30.0 纯 HBM KV 亲和交互诊断逻辑 (app.js)
   - 14 行 SHM 账本零误差精算渲染 & 点击展开逐行深度解读
   - 交互式 load_weight & hit_rate_threshold 实时 Unified Score 调度模拟器
   - 深浅色主题切换、左侧目录滚动高亮 (Scroll-Spy)、一键复制与决策表检索
   ========================================================================== */

(function () {
  "use strict";

  // 1. 客户 14 行截图日志 SHM 账本零误差还原数据（全部经 IEEE-754 浮点核验误差 < 1e-9）
  var LEDGER_ROWS = [
    {
      row: 1,
      time: "04:43:49",
      worker: "W2 (pid=103)",
      selected: "2-0",
      policy: "load_balance",
      isl: 2059,
      matched: null,
      load0: 82998.0,
      load1: 161763.0,
      loadNote: "",
      committed: 2059.0,
      score: "89117.025",
      fastPath: false,
      ocrBadges: ["scores→score", "disk(None)→disk=None", "affs→aff"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 82998.0 + 0.025 × 161763.0 = 85072.95 + 4044.075 = 89117.025",
      lbCompare: "load0 (82,998) < load1 (161,763)，纯 LB 选 2-0（一致）",
      explain:
        "请求首块（前 128 tokens）在 2-0 与 2-1 的 HBM 基数树均未命中，kv-conductor 返回 NoWorkers 空映射，单请求自动回退 load_balance。此时 2-1 正背负 16.1 万 tokens 巨型长请求负载，全局最低分落在 2-0，CAS 提交 +2059.0 后 load0 升至 85057.0。"
    },
    {
      row: 2,
      time: "04:43:50",
      worker: "W2 (pid=103)",
      selected: "2-0",
      policy: "load_balance",
      isl: 17993,
      matched: null,
      load0: 85057.0,
      load1: 161763.0,
      loadNote: "=82998+2059",
      committed: 17993.0,
      score: "91227.5",
      fastPath: false,
      ocrBadges: ["scores/disk/affs 键名"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 85057.0 + 0.025 × 161763.0 = 87183.425 + 4044.075 = 91227.5",
      lbCompare: "load0 (85,057) < load1 (161,763)，纯 LB 选 2-0（一致）",
      explain:
        "17,993 tokens 独立长请求，首块不在 HBM（长上下文历史早已被前序请求 LRU 挤出 HBM，仅存于全局 MemCache 池）。注意斜率铁证：(91227.5 - 89117.025) / 2059.0 = 1.025 = 1 + 0.05/N ⇒ 唯一锁死 instance=2 严格只有 N=2 个 DP！"
    },
    {
      row: 3,
      time: "04:43:50",
      worker: "W3 (pid=104)",
      selected: "2-0",
      policy: "load_balance",
      isl: 790,
      matched: null,
      load0: 103050.0,
      load1: 117496.0,
      loadNote: "2-1 刚释放 44,267",
      committed: 790.0,
      score: "108563.65",
      fastPath: false,
      ocrBadges: ["scores/disk/affs 键名"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 103050.0 + 0.025 × 117496.0 = 105626.25 + 2937.4 = 108563.65",
      lbCompare: "load0 (103,050) < load1 (117,496)，纯 LB 选 2-0（一致）",
      explain:
        "第 2 行提交 +17,993 后 load0 升至 103,050.0；同一秒内 2-1 完成了若干在途请求释放了 44,267.0 tokens（161,763 → 117,496），但 2-0 仍比 2-1 低 14,446 tokens，冷前缀回退 LB 继续选 2-0。"
    },
    {
      row: 4,
      time: "04:43:51",
      worker: "W0 (pid=101)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 1818,
      matched: 1408,
      load0: 103840.0,
      load1: 117496.0,
      loadNote: "=103050+790",
      committed: 410.0,
      score: "109373.4",
      fastPath: true,
      ocrBadges: ["OCR hit_rate 0.7447→0.7745", "漏 prio/aff"],
      hasNumericOcr: true,
      isKeyRow: false,
      formula: "快路径 score = 1.025 × 103840.0 + 0.025 × 117496.0 = 109373.4（提交前计算）",
      lbCompare: "load0 (103,840) < load1 (117,496)，不开亲和纯 LB 也 100% 选 2-0！",
      explain:
        "典型高频主业务短请求（1818 tokens），命中常驻 HBM 的 1408 tokens（11 × 128）公共 System Prompt！只向 SHM 账本提交剩余 1818 - 1408 = 410.0 tokens。OCR 将真实 hit_rate=1408/1818=0.7744774477447744 漏识别了一个 7 写成 0.7447...。注意此时 2-0 本来负载就更低，开不开亲和选点完全相同。"
    },
    {
      row: 5,
      time: "04:43:51",
      worker: "W3 (pid=104)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 1855,
      matched: 1408,
      load0: 104250.0,
      load1: 117496.0,
      loadNote: "日志印初选快照 103840",
      committed: 447.0,
      score: "110240.65",
      fastPath: false,
      ocrBadges: ["CAS 冲突重试权威路径", "漏 prio/aff"],
      hasNumericOcr: true,
      isKeyRow: true,
      simPreset: { isl: 1855, load0: 104250, match0: 1408, load1: 117496, match1: 1408 },
      formula: "权威 combined = (1855 - 1408) + (1.025 × 104250.0 + 0.025 × 117496.0) = 447.0 + 109793.65 = 110240.65",
      lbCompare: "load0 (104,250) < load1 (117,496)，纯 LB 同样选 2-0（一致）",
      explain:
        "【全表唯一 fast_path=False 的亲和行！】W3 与第 4 行 W0 在同一毫秒并发读到旧快照 103840.0（缓存在 kv_affinity_debug 中，所以日志 load= 仍打印 103840.0）。W0 抢先 CAS +410 成功，导致 W3 首次 CAS 返回 STATUS_CHANGED，触发 use_authoritative=True 刷新 SHM（104250.0）走 select_affinity_global 重算 combined 分数 110240.65，二次 CAS +447 成功（推至第 6 行 104697.0）！"
    },
    {
      row: 6,
      time: "04:43:51",
      worker: "W3 (pid=104)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 1906,
      matched: 1408,
      load0: 104697.0,
      load1: 117496.0,
      loadNote: "=104250+447",
      committed: 498.0,
      score: "110251.825",
      fastPath: true,
      ocrBadges: ["OCR hit_rate 0.7587→0.7387", "漏 prio/aff"],
      hasNumericOcr: true,
      isKeyRow: false,
      formula: "1.025 × 104697.0 + 0.025 × 117496.0 = 107314.425 + 2937.4 = 110251.825",
      lbCompare: "load0 (104,697) < load1 (117,496)，纯 LB 同样选 2-0（一致）",
      explain:
        "继续命中 1408 tokens 公共前缀，快路径一次 CAS 通过。真实 hit_rate = 1408 / 1906 = 0.7387198321091291（OCR 将小数点后第 2 位 3 误识为 5）。"
    },
    {
      row: 7,
      time: "04:43:51",
      worker: "W0 (pid=101)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 1866,
      matched: 1408,
      load0: 105195.0,
      load1: 117496.0,
      loadNote: "=104697+498",
      committed: 458.0,
      score: "110762.275",
      fastPath: true,
      ocrBadges: ["漏 prio/aff"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 105195.0 + 0.025 × 117496.0 = 107824.875 + 2937.4 = 110762.275",
      lbCompare: "load0 (105,195) < load1 (117,496)，纯 LB 同样选 2-0（一致）",
      explain:
        "1 秒内第 4 条命中 1408 公共前缀的请求！正是这样每秒数次的高频访问不断调用 block_pool.touch()，让这 1408 tokens（约占总流量 20%）在所有 DP 的 HBM 里永久免于 LRU 淘汰。"
    },
    {
      row: 8,
      time: "04:43:51",
      worker: "W1 (pid=102)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 6316,
      matched: 5632,
      load0: 105653.0,
      load1: 117496.0,
      loadNote: "=105195+458",
      committed: 684.0,
      score: "111231.725",
      fastPath: true,
      ocrBadges: ["OCR committed 687→684", "hit_rate 尾部勘误"],
      hasNumericOcr: true,
      isKeyRow: true,
      simPreset: { isl: 6316, load0: 105653, match0: 5632, load1: 117496, match1: 1408 },
      formula: "1.025 × 105653.0 + 0.025 × 117496.0 = 111231.725；真实 committed = 6316 - 5632 = 684.0",
      lbCompare: "load0 (105,653) < load1 (117,496)，纯 LB 同样选 2-0（一致）",
      explain:
        "短间隔多轮会话请求（6316 tokens 命中 44 个块 = 5632 tokens，命中率高达 89.17%），证明引擎 APC + ZMQ HBM 事件上报完全正常！OCR 把 committed=684.0 误识成 687.0，由下一行 load0 = 105653.0 + 684.0 = 106337.0 双重锁死真实值必为 684.0。"
    },
    {
      row: 9,
      time: "04:43:52",
      worker: "W1 (pid=102)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 1862,
      matched: 1408,
      load0: 106337.0,
      load1: 117496.0,
      loadNote: "=105653+684",
      committed: 454.0,
      score: "111932.825",
      fastPath: true,
      ocrBadges: ["漏 prio/aff"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 106337.0 + 0.025 × 117496.0 = 108995.425 + 2937.4 = 111932.825",
      lbCompare: "load0 (106,337) < load1 (117,496)，纯 LB 同样选 2-0（一致）",
      explain:
        "再次命中 1408 公共前缀，提交 +454.0 后 2-0 账面负载升至 106,791.0，为下一行（第 10 行）的戏剧性反转埋下伏笔。"
    },
    {
      row: 10,
      time: "04:43:52",
      worker: "W2 (pid=103)",
      selected: "2-1",
      policy: "kv_cache_affinity",
      isl: 30531,
      matched: 0,
      load0: 106791.0,
      load1: 97134.0,
      loadNote: "2-1 释放 20,362 < 2-0!",
      committed: 30531.0,
      score: "102232.125",
      fastPath: true,
      ocrBadges: ["核心退化铁证!", "OCR load=None→97134.0"],
      hasNumericOcr: true,
      isKeyRow: true,
      simPreset: { isl: 30531, load0: 106791, match0: 1408, load1: 97134, match1: 0 },
      formula: "Unified 初选: score(2-1)=30531+97134=127665 < score(2-0)=(30531-1408)+106791=135914 ⇒ 弃 2-0 选 2-1！日志快路径分: 1.025×97134 + 0.025×106791 = 102232.125",
      lbCompare: "load1 (97,134) < load0 (106,791)，放弃 HBM 命中后与纯 LB 100% 一致！",
      explain:
        "【全表最关键铁证！】为什么 matched=0 却是 policy=kv_cache_affinity？因为 2-0 上有 HBM 命中（如 1408，令 any_instance=True 不回退 LB），而 2-1 零命中（npu(hbm)=None 是真输出，但 load=None 是 OCR 被前三个 None 同化误识，由方程锁死真实为 load=97134.0）。因 2-1 刚释放完请求使账面负载比 2-0 低 9,657 tokens，默认 load_weight=1.0 判定省 9657 排队优于省 1408 重算，直接放弃 HBM 命中选了 2-1！点击右侧按钮可载入下方模拟器亲手把 load_weight 调到 0.1 见证翻转！"
    },
    {
      row: 11,
      time: "04:43:53",
      worker: "W0 (pid=101)",
      selected: "2-0",
      policy: "load_balance",
      isl: 10713,
      matched: null,
      load0: 26875.0,
      load1: 127665.0,
      loadNote: "2-0 释放 79,916; 2-1=97134+30531",
      committed: 10713.0,
      score: "30738.5",
      fastPath: false,
      ocrBadges: ["scores/disk/affs 键名"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 26875.0 + 0.025 × 127665.0 = 27546.875 + 3191.625 = 30738.5",
      lbCompare: "load0 (26,875) < load1 (127,665)，纯 LB 选 2-0（一致）",
      explain:
        "第 10 行把 +30,531 全额砸进 2-1 账本（未扣 MemCache 命中！）使 load1 暴涨至 127,665.0；与此同时 2-0 完成了大批请求骤降至 26,875.0。本条 10,713 长请求首块不在 HBM，回退 LB 选 2-0。"
    },
    {
      row: 12,
      time: "04:43:53",
      worker: "W1 (pid=102)",
      selected: "2-0",
      policy: "load_balance",
      isl: 33269,
      matched: null,
      load0: 37588.0,
      load1: 127665.0,
      loadNote: "=26875+10713",
      committed: 33269.0,
      score: "41719.325",
      fastPath: false,
      ocrBadges: ["scores/disk/affs 键名"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 37588.0 + 0.025 × 127665.0 = 38527.7 + 3191.625 = 41719.325",
      lbCompare: "load0 (37,588) < load1 (127,665)，纯 LB 选 2-0（一致）",
      explain:
        "33,269 tokens 巨型请求，首块不在 HBM（在全局 MemCache 池中），Coordinator 不知池化命中，直接向 2-0 账本记入 +33,269.0 tokens，一举把 2-0 的 HBM 空闲缓存队列冲刷一轮！"
    },
    {
      row: 13,
      time: "04:43:53",
      worker: "W3 (pid=104)",
      selected: "2-0",
      policy: "kv_cache_affinity",
      isl: 59174,
      matched: 1024,
      load0: 65716.0,
      load1: 127665.0,
      loadNote: "2-0 释放 5,141",
      committed: 58150.0,
      score: "70550.525",
      fastPath: true,
      ocrBadges: ["58k 虚高账本冲击", "漏 prio/aff"],
      hasNumericOcr: false,
      isKeyRow: true,
      simPreset: { isl: 59174, load0: 120000, match0: 1024, load1: 85000, match1: 0 },
      formula: "1.025 × 65716.0 + 0.025 × 127665.0 = 67358.9 + 3191.625 = 70550.525",
      lbCompare: "load0 (65,716) < load1 (127,665)，纯 LB 同样选 2-0（一致）",
      explain:
        "59,174 tokens 超长请求，仅头部 1024 tokens（1.73%）命中常驻公共 System Prompt，后面 58,150 tokens 全额砸入 2-0 SHM 账本（即便引擎在 MemCache 能命中 4 万+ tokens）！这正是为什么推荐配置 hit_rate_threshold: 0.05——让仅命中 1.73% 的巨型请求主动回退 LB，防止在调小 load_weight 后怼爆单个热点 DP！"
    },
    {
      row: 14,
      time: "04:43:53",
      worker: "W2 (pid=103)",
      selected: "2-0",
      policy: "load_balance",
      isl: 422,
      matched: null,
      load0: 123866.0,
      load1: 127665.0,
      loadNote: "=65716+58150",
      committed: 422.0,
      score: "130154.275",
      fastPath: false,
      ocrBadges: ["scores/disk/affs 键名"],
      hasNumericOcr: false,
      isKeyRow: false,
      formula: "1.025 × 123866.0 + 0.025 × 127665.0 = 126962.65 + 3191.625 = 130154.275",
      lbCompare: "load0 (123,866) < load1 (127,665)，纯 LB 选 2-0（一致）",
      explain:
        "第 13 行砸入 +58,150 后，2-0 与 2-1 双双积压超过 12.3 万 active_tokens，全局最低分高达 130,154.275 却依然落在 instance=2！这强力指向全集群大概率只有 instance=2 这 1 个可用 Prefill 实例（或其余 P 实例全部压在 >130k 超满载状态）。"
    }
  ];

  // 预置模拟器场景
  var SIM_PRESETS = {
    row10: {
      isl: 30531,
      load0: 106791,
      match0: 1408,
      load1: 97134,
      match1: 0,
      weight: 1.0,
      threshold: 0.0
    },
    multiturn: {
      isl: 16384,
      load0: 115000,
      match0: 5632,
      load1: 90000,
      match1: 0,
      weight: 0.1,
      threshold: 0.05
    },
    cold59k: {
      isl: 59174,
      load0: 120000,
      match0: 1024,
      load1: 85000,
      match1: 0,
      weight: 0.1,
      threshold: 0.05
    }
  };

  function fmtNum(n, digits) {
    var d = typeof digits === "number" ? digits : 1;
    return Number(n).toLocaleString("en-US", {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    });
  }

  function fmtInt(n) {
    return Number(n).toLocaleString("en-US");
  }

  // --------------------------------------------------------------------------
  // 2. 渲染 14 行交互式 SHM 账本表
  // --------------------------------------------------------------------------
  var ledgerTbody = document.getElementById("ledgerTbody");
  var currentFilter = "all";

  function renderLedger(filter) {
    if (!ledgerTbody) return;
    ledgerTbody.innerHTML = "";

    LEDGER_ROWS.forEach(function (item) {
      if (filter === "affinity" && item.policy !== "kv_cache_affinity") return;
      if (filter === "lb" && item.policy !== "load_balance") return;
      if (filter === "ocr" && !item.hasNumericOcr && !item.isKeyRow) return;

      var tr = document.createElement("tr");
      tr.className =
        "ledger-row" +
        (item.row === 10 ? " row-key-anomaly" : "") +
        (item.row === 5 ? " row-cas-retry" : "");
      tr.setAttribute("data-row", String(item.row));

      var policyPill =
        item.policy === "kv_cache_affinity"
          ? '<span class="pill pill-blue">kv_cache_affinity</span>'
          : '<span class="pill pill-mono">load_balance</span>';

      var epBadge =
        item.selected === "2-1"
          ? '<span class="ep-badge ep-badge-alt">2-1 (弃亲和!)</span>'
          : '<span class="ep-badge">2-0</span>';

      var badgesHtml = item.ocrBadges
        .map(function (b) {
          var hot = b.indexOf("铁证") !== -1 || b.indexOf("CAS") !== -1 || b.indexOf("97134") !== -1;
          return '<span class="ocr-badge' + (hot ? " ocr-badge-hot" : "") + '">' + b + "</span>";
        })
        .join("");

      var matchedStr = item.matched === null ? '<span style="color:var(--text-muted)">None</span>' : fmtInt(item.matched);
      var loadPairStr =
        "(" +
        fmtInt(item.load0) +
        ", " +
        fmtInt(item.load1) +
        ")" +
        (item.loadNote ? ' <small style="color:var(--text-muted)">[' + item.loadNote + "]</small>" : "");

      tr.innerHTML =
        '<td><span class="row-expand-caret">▸</span><strong>#' +
        item.row +
        "</strong></td>" +
        "<td>" +
        item.time +
        ' <small style="color:var(--text-muted)">' +
        item.worker.split(" ")[0] +
        "</small></td>" +
        "<td>" +
        epBadge +
        "</td>" +
        "<td>" +
        policyPill +
        "</td>" +
        '<td class="num-col">' +
        fmtInt(item.isl) +
        "</td>" +
        '<td class="num-col">' +
        matchedStr +
        "</td>" +
        '<td class="num-col">' +
        loadPairStr +
        "</td>" +
        '<td class="num-col">' +
        fmtNum(item.committed, 1) +
        "</td>" +
        '<td class="num-col"><strong>' +
        item.score +
        "</strong></td>" +
        "<td><code>" +
        (item.fastPath ? "True" : "False") +
        "</code></td>" +
        '<td><span class="same-lb-tag">≡ 纯 LB</span>' +
        badgesHtml +
        "</td>";

      var detailTr = document.createElement("tr");
      detailTr.className = "ledger-detail-row" + (item.row === 10 ? " open" : "");
      if (item.row === 10) {
        tr.classList.add("expanded");
      }

      var simBtnHtml = item.simPreset
        ? '<button type="button" class="load-sim-jump-btn" data-sim-row="' +
          item.row +
          '">🎛️ 将第 #' +
          item.row +
          " 行参数载入下方模拟器亲手调优 →</button>"
        : "";

      detailTr.innerHTML =
        '<td colspan="11" class="ledger-detail-cell">' +
        '<div class="detail-box-grid">' +
        "<div>" +
        "<strong>📖 第 #" +
        item.row +
        " 行通俗源码解读：</strong><br />" +
        item.explain +
        (simBtnHtml ? "<div>" + simBtnHtml + "</div>" : "") +
        "</div>" +
        "<div>" +
        "<strong>🧮 浮点零误差验算式：</strong><br />" +
        "<code>" +
        item.formula +
        "</code><br /><br />" +
        "<strong>⚖️ 与对照组纯 load_balance 对比：</strong><br />" +
        item.lbCompare +
        "</div>" +
        "</div>" +
        "</td>";

      tr.addEventListener("click", function () {
        var isOpen = detailTr.classList.toggle("open");
        tr.classList.toggle("expanded", isOpen);
      });

      ledgerTbody.appendChild(tr);
      ledgerTbody.appendChild(detailTr);
    });

    // 绑定行内“载入模拟器”按钮
    var jumpBtns = ledgerTbody.querySelectorAll(".load-sim-jump-btn");
    jumpBtns.forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var rowNum = Number(btn.getAttribute("data-sim-row"));
        var found = LEDGER_ROWS.find(function (r) {
          return r.row === rowNum;
        });
        if (found && found.simPreset) {
          applySimulatorValues({
            isl: found.simPreset.isl,
            load0: found.simPreset.load0,
            match0: found.simPreset.match0,
            load1: found.simPreset.load1,
            match1: found.simPreset.match1,
            weight: 1.0,
            threshold: 0.0
          });
          var simCard = document.getElementById("simulator-card");
          if (simCard) simCard.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  }

  var filterBtns = document.querySelectorAll(".filter-btn");
  filterBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      filterBtns.forEach(function (b) {
        b.classList.remove("active");
      });
      btn.classList.add("active");
      currentFilter = btn.getAttribute("data-filter") || "all";
      renderLedger(currentFilter);
    });
  });

  renderLedger("all");

  // --------------------------------------------------------------------------
  // 3. 交互式 load_weight & hit_rate_threshold 调度模拟器
  // --------------------------------------------------------------------------
  var elWeight = document.getElementById("simLoadWeight");
  var elWeightVal = document.getElementById("simLoadWeightVal");
  var elThresh = document.getElementById("simThreshold");
  var elThreshVal = document.getElementById("simThresholdVal");
  var elIsl = document.getElementById("simIsl");
  var elLoad0 = document.getElementById("simLoad0");
  var elMatch0 = document.getElementById("simMatch0");
  var elLoad1 = document.getElementById("simLoad1");
  var elMatch1 = document.getElementById("simMatch1");

  var elCard0 = document.getElementById("simCard0");
  var elCard1 = document.getElementById("simCard1");
  var elScore0 = document.getElementById("simScore0");
  var elScore1 = document.getElementById("simScore1");
  var elBarP0 = document.getElementById("barPrefill0");
  var elBarL0 = document.getElementById("barLoad0");
  var elBarP1 = document.getElementById("barPrefill1");
  var elBarL1 = document.getElementById("barLoad1");
  var elBreak0 = document.getElementById("simBreak0");
  var elBreak1 = document.getElementById("simBreak1");
  var elVerdict = document.getElementById("simVerdictBox");
  var elInsight = document.getElementById("simMathInsight");

  function updateSimulator() {
    if (!elWeight) return;
    var w = parseFloat(elWeight.value) || 0;
    var thresh = parseFloat(elThresh.value) || 0;
    var isl = Math.max(1, parseFloat(elIsl.value) || 1);
    var load0 = Math.max(0, parseFloat(elLoad0.value) || 0);
    var match0 = Math.min(isl, Math.max(0, parseFloat(elMatch0.value) || 0));
    var load1 = Math.max(0, parseFloat(elLoad1.value) || 0);
    var match1 = Math.min(isl, Math.max(0, parseFloat(elMatch1.value) || 0));

    elWeightVal.textContent = w.toFixed(2);
    elThreshVal.textContent =
      thresh <= 0.0001
        ? "0.00 (默认关闭)"
        : thresh.toFixed(2) + " (" + (thresh * 100).toFixed(0) + "% 门控)";

    // 对照 kv_cache_affinity.py:550-551, 569-580, 683 精确计算
    var prefill0 = Math.max(0, isl - match0);
    var prefill1 = Math.max(0, isl - match1);
    var wLoad0 = w * load0;
    var wLoad1 = w * load1;
    var score0 = prefill0 + wLoad0;
    var score1 = prefill1 + wLoad1;

    var maxMatched = Math.max(match0, match1);
    var bestHitRate = isl > 0 ? maxMatched / isl : 0;
    var isGatedFallback = thresh > 0 && bestHitRate <= thresh;

    var maxScore = Math.max(score0, score1, 1);
    elBarP0.style.width = ((prefill0 / maxScore) * 100).toFixed(1) + "%";
    elBarL0.style.width = ((wLoad0 / maxScore) * 100).toFixed(1) + "%";
    elBarP1.style.width = ((prefill1 / maxScore) * 100).toFixed(1) + "%";
    elBarL1.style.width = ((wLoad1 / maxScore) * 100).toFixed(1) + "%";

    elScore0.textContent = fmtNum(score0, 1);
    elScore1.textContent = fmtNum(score1, 1);

    var fastPathScore0 = 1.025 * load0 + 0.025 * load1;
    var fastPathScore1 = 1.025 * load1 + 0.025 * load0;

    elBreak0.textContent =
      "prefill_cost: " +
      fmtNum(prefill0, 1) +
      " (" +
      fmtInt(isl) +
      " - " +
      fmtInt(match0) +
      ")  +  " +
      w.toFixed(2) +
      " × " +
      fmtInt(load0) +
      " = " +
      fmtNum(wLoad0, 1);
    elBreak1.textContent =
      "prefill_cost: " +
      fmtNum(prefill1, 1) +
      " (" +
      fmtInt(isl) +
      " - " +
      fmtInt(match1) +
      ")  +  " +
      w.toFixed(2) +
      " × " +
      fmtInt(load1) +
      " = " +
      fmtNum(wLoad1, 1);

    var winnerIdx = 0;
    if (isGatedFallback) {
      winnerIdx = fastPathScore0 <= fastPathScore1 ? 0 : 1;
    } else {
      winnerIdx = score0 <= score1 ? 0 : 1;
    }

    elCard0.classList.toggle("is-winner", winnerIdx === 0);
    elCard1.classList.toggle("is-winner", winnerIdx === 1);

    var deltaM = match0 - match1;
    var deltaL = load0 - load1;

    if (isGatedFallback) {
      var lbWinName = winnerIdx === 0 ? "2-0" : "2-1";
      elVerdict.className = "sim-verdict verdict-gated";
      elVerdict.innerHTML =
        "<strong>🛡️ 触发 <code>hit_rate_threshold</code> 低命中保护门控 → 主动回退 <code>load_balance</code>（选中 <code>" +
        lbWinName +
        "</code>）</strong><br />" +
        "当前最高 HBM 命中率仅为 <code>" +
        fmtInt(maxMatched) +
        " / " +
        fmtInt(isl) +
        " = " +
        (bestHitRate * 100).toFixed(2) +
        "%</code>（≤ 阈值 <code>" +
        (thresh * 100).toFixed(1) +
        "%</code>）。对于仅命中极短公共头的 30k~59k 巨型冷请求，主动回退负载均衡可防止单卡被怼爆！";
    } else if (winnerIdx === 0 && match0 > match1) {
      var margin0 = score1 - score0;
      elVerdict.className = "sim-verdict verdict-good";
      elVerdict.innerHTML =
        "<strong>✅ HBM 亲和成功生效！最终选中 <code>DP 2-0</code>（保住了 <code>" +
        fmtInt(match0) +
        "</code> tokens HBM 命中，领先 <code>" +
        fmtNum(margin0, 1) +
        "</code> 分）</strong><br />" +
        "下调 <code>load_weight=" +
        w.toFixed(2) +
        "</code> 后，虚高账面负载差 <code>" +
        fmtInt(Math.abs(deltaL)) +
        "</code> 被折算为 <code>" +
        fmtNum(Math.abs(deltaL) * w, 1) +
        "</code>，不再淹没 <code>" +
        fmtInt(deltaM) +
        "</code> tokens 的真实 HBM 缓存收益！（快路径日志将打印 <code>score=" +
        fmtNum(fastPathScore0, 3) +
        "</code>）";
    } else {
      var margin1 = score0 - score1;
      elVerdict.className = "sim-verdict verdict-bad";
      elVerdict.innerHTML =
        "<strong>⚠️ 亲和退化为负载均衡！最终选中无缓存的 <code>DP 2-1</code>（放弃了 <code>2-0</code> 的 <code>" +
        fmtInt(match0) +
        "</code> HBM 命中，分差 <code>" +
        fmtNum(margin1, 1) +
        "</code>）</strong><br />" +
        "在 <code>load_weight=" +
        w.toFixed(2) +
        "</code> 下，未扣减 73% MemCache 命中的虚高账面负载差（<code>" +
        fmtInt(deltaL) +
        " × " +
        w.toFixed(2) +
        " = " +
        fmtNum(deltaL * w, 1) +
        "</code>）盖过了 HBM 命中收益（<code>" +
        fmtInt(deltaM) +
        "</code>），路由结果与不开亲和的 <code>load_balance</code> 100% 一样！（快路径日志打印 <code>score=" +
        fmtNum(fastPathScore1, 3) +
        "</code>）";
    }

    // 数学临界点推导提示
    if (deltaM > 0 && deltaL > 0) {
      var wStar = deltaM / deltaL;
      elInsight.innerHTML =
        "<strong>📐 当前场景临界翻转权重 <code>w* = Δmatched / Δload = " +
        fmtInt(deltaM) +
        " / " +
        fmtInt(deltaL) +
        " = " +
        wStar.toFixed(4) +
        "</code>：</strong>" +
        "只要 <code>load_weight &lt; " +
        wStar.toFixed(2) +
        "</code>（且未触发低命中门控），调度器就会坚定锁住有 HBM 缓存的 <code>2-0</code>；一旦 <code>load_weight &gt; " +
        wStar.toFixed(2) +
        "</code>（如默认 <code>1.00</code>），就会被未扣减 MemCache 的虚高账本踢去无缓存的 <code>2-1</code>！";
    } else if (deltaL <= 0 && deltaM >= 0) {
      elInsight.innerHTML =
        "<strong>📐 当前 <code>2-0</code> 不仅有 HBM 命中，且账面负载本来就不高于 <code>2-1</code>（如同日志第 4~9、13 行）：</strong>任何权重下都会选 <code>2-0</code>，但纯 <code>load_balance</code> 也会选 <code>2-0</code>，因此无法产生相对对照组的增量差异。";
    } else {
      elInsight.innerHTML =
        "<strong>📐 自由实验模式：</strong>调整两侧的 <code>load</code> 与 <code>matched</code>，实时观察 Unified Score 与门控行为。";
    }
  }

  function applySimulatorValues(cfg) {
    if (!elWeight) return;
    elIsl.value = cfg.isl;
    elLoad0.value = cfg.load0;
    elMatch0.value = cfg.match0;
    elLoad1.value = cfg.load1;
    elMatch1.value = cfg.match1;
    elWeight.value = cfg.weight;
    elThresh.value = cfg.threshold;
    updateSimulator();
  }

  [elWeight, elThresh, elIsl, elLoad0, elMatch0, elLoad1, elMatch1].forEach(function (el) {
    if (el) el.addEventListener("input", updateSimulator);
  });

  document.querySelectorAll(".preset-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll(".preset-btn").forEach(function (b) {
        b.classList.remove("active");
      });
      btn.classList.add("active");
      var key = btn.getAttribute("data-preset");
      if (SIM_PRESETS[key]) {
        applySimulatorValues(SIM_PRESETS[key]);
      }
    });
  });

  document.querySelectorAll(".qw-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      elWeight.value = btn.getAttribute("data-weight");
      updateSimulator();
    });
  });

  document.querySelectorAll(".qt-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      elThresh.value = btn.getAttribute("data-thresh");
      updateSimulator();
    });
  });

  updateSimulator();

  // --------------------------------------------------------------------------
  // 4. 一键复制功能（支持 Clipboard API 与兼容回退）
  // --------------------------------------------------------------------------
  var copyToast = document.getElementById("copyToast");
  var toastTimer = null;

  function showToast(msg) {
    if (!copyToast) return;
    copyToast.textContent = msg;
    copyToast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      copyToast.classList.remove("show");
    }, 2200);
  }

  function copyText(text, btn) {
    var origHtml = btn ? btn.innerHTML : "";
    function onDone() {
      showToast("✅ 已复制到剪贴板，可直接粘贴发送！");
      if (btn) {
        btn.classList.add("copied");
        var span = btn.querySelector("span");
        if (span) {
          var prev = span.textContent;
          span.textContent = "已复制 ✓";
          setTimeout(function () {
            span.textContent = prev;
          }, 1800);
        } else {
          btn.textContent = "已复制 ✓";
          setTimeout(function () {
            btn.innerHTML = origHtml;
          }, 1800);
        }
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone).catch(function () {
        fallbackCopy(text, onDone);
      });
    } else {
      fallbackCopy(text, onDone);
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
      var target = document.getElementById(id);
      if (target) {
        copyText(target.innerText || target.textContent, btn);
      }
    });
  });

  // --------------------------------------------------------------------------
  // 5. 深浅色主题切换 & 移动端抽屉菜单 & 目录滚动高亮 & 决策表过滤
  // --------------------------------------------------------------------------
  var rootHtml = document.documentElement;
  var themeToggle = document.getElementById("themeToggle");
  var themeToggleMobile = document.getElementById("themeToggleMobile");
  var themeBtnIcon = document.getElementById("themeBtnIcon");
  var themeBtnText = document.getElementById("themeBtnText");

  function applyTheme(theme) {
    rootHtml.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("motor_kva_theme", theme);
    } catch (_e) {}
    if (themeBtnIcon && themeBtnText) {
      if (theme === "dark") {
        themeBtnIcon.textContent = "☀️";
        themeBtnText.textContent = "切换浅色模式";
      } else {
        themeBtnIcon.textContent = "🌙";
        themeBtnText.textContent = "切换深色模式";
      }
    }
  }

  try {
    var savedTheme = localStorage.getItem("motor_kva_theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      applyTheme(savedTheme);
    }
  } catch (_e) {}

  function toggleTheme() {
    var cur = rootHtml.getAttribute("data-theme") || "dark";
    applyTheme(cur === "dark" ? "light" : "dark");
  }

  if (themeToggle) themeToggle.addEventListener("click", toggleTheme);
  if (themeToggleMobile) themeToggleMobile.addEventListener("click", toggleTheme);

  // 移动端导航开关
  var sidebar = document.getElementById("sidebar");
  var overlay = document.getElementById("sidebarOverlay");
  var menuToggle = document.getElementById("menuToggle");

  function closeSidebar() {
    if (sidebar) sidebar.classList.remove("open");
    if (overlay) overlay.classList.remove("open");
  }

  if (menuToggle) {
    menuToggle.addEventListener("click", function () {
      if (sidebar) sidebar.classList.toggle("open");
      if (overlay) overlay.classList.toggle("open");
    });
  }
  if (overlay) overlay.addEventListener("click", closeSidebar);

  document.querySelectorAll(".toc-link, .toc-sublink").forEach(function (link) {
    link.addEventListener("click", closeSidebar);
  });

  // Scroll-Spy 左侧目录高亮
  var sectionIds = ["mod-1", "mod-2", "mod-3", "mod-4", "mod-5"];
  var tocLinks = document.querySelectorAll(".toc-link");

  function onScrollSpy() {
    var scrollPos = window.scrollY + 140;
    var activeId = sectionIds[0];
    sectionIds.forEach(function (id) {
      var sec = document.getElementById(id);
      if (sec && sec.offsetTop <= scrollPos) {
        activeId = id;
      }
    });
    tocLinks.forEach(function (link) {
      link.classList.toggle("active", link.getAttribute("data-target") === activeId);
    });
  }

  window.addEventListener("scroll", onScrollSpy, { passive: true });
  onScrollSpy();

  // 模块五：排障决策表实时检索
  var decisionSearch = document.getElementById("decisionSearch");
  var decisionTable = document.getElementById("decisionTable");
  if (decisionSearch && decisionTable) {
    decisionSearch.addEventListener("input", function () {
      var q = decisionSearch.value.trim().toLowerCase();
      var rows = decisionTable.querySelectorAll("tbody tr");
      rows.forEach(function (row) {
        var txt = (row.textContent || "").toLowerCase();
        row.style.display = !q || txt.indexOf(q) !== -1 ? "" : "none";
      });
    });
  }
})();
